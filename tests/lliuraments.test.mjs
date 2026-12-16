import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addPractice,
  addStudent,
  cellStatus,
  deletePractice,
  deleteStudent,
  filterStudents,
  markDelivery,
  practiceStats,
  renamePractice,
  renameStudent,
  renderCellText,
  studentTotals,
  undoDelivery,
} from '../webs/lliuraments.js';

// A data object shaped like GET /api/data: practices carry the dueDate that
// cellStatus compares each delivery date against.
const data = {
  practices: [
    { id: 1, title: 'P1', dueDate: '2026-10-15' },
    { id: 2, title: 'P2', dueDate: '2026-11-10' },
    { id: 3, title: 'P3', dueDate: '2026-12-12' },
    { id: 4, title: 'P4', dueDate: '2026-12-01' },
  ],
  students: [{ id: 1, name: 'A', group: 'G' }],
  deliveries: [
    { studentId: 1, practiceId: 1, date: '2026-10-14' }, // before the due date
    { studentId: 1, practiceId: 2, date: '2026-11-12' }, // after the due date
    { studentId: 1, practiceId: 4, date: '2026-12-01' }, // exactly on the due date
  ],
};

test('cellStatus returns "pending" when there is no delivery', () => {
  assert.equal(cellStatus(data, 1, 3), 'pending');
});

test('cellStatus returns "on-time" when delivered before the due date', () => {
  assert.equal(cellStatus(data, 1, 1), 'on-time');
});

test('cellStatus returns "late" when delivered after the due date', () => {
  assert.equal(cellStatus(data, 1, 2), 'late');
});

test('cellStatus treats a delivery on the due date as on-time (boundary)', () => {
  assert.equal(cellStatus(data, 1, 4), 'on-time');
});

// The UTC calendar day (a UTC-midnight timestamp) a date falls on.
function utcDay(value) {
  return Math.floor(new Date(value).getTime() / 86_400_000);
}

test('cellStatus compares dates as UTC calendar days, not local calendar days', () => {
  // These two timestamps are on DIFFERENT UTC calendar days (the 15th vs the
  // 16th), yet in common time zones (e.g. UTC+11 or UTC-5) they fall on the
  // SAME local calendar day. A correct UTC-day comparison sees the delivery as
  // one day late; a buggy local-day comparison would see them as the same day
  // and wrongly answer "on-time". So this assertion fails if the comparison
  // were done in local time, whatever the machine's time zone is.
  const dueDate = '2026-10-15T23:00:00Z'; // UTC day 2026-10-15
  const date = '2026-10-16T04:00:00Z'; // UTC day 2026-10-16

  // Guard: the two dates really are on different UTC calendar days.
  assert.notEqual(utcDay(date), utcDay(dueDate));

  const data = {
    practices: [{ id: 9, title: 'P9', dueDate }],
    students: [{ id: 1, name: 'A', group: 'G' }],
    deliveries: [{ studentId: 1, practiceId: 9, date }],
  };
  assert.equal(cellStatus(data, 1, 9), 'late');
});

test('renderCellText maps each status to its Catalan label', () => {
  assert.equal(renderCellText('on-time'), 'Lliurat');
  assert.equal(renderCellText('late'), 'Tard');
  assert.equal(renderCellText('pending'), 'Pendent');
});

// --- markDelivery -----------------------------------------------------------

// The message of the Error `fn` throws, or undefined when it does not throw.
// Comparing this with assert.equal makes a wrong or missing throw fail clearly.
function thrownMessage(fn) {
  try {
    fn();
    return undefined;
  } catch (error) {
    return error.message;
  }
}

test('markDelivery adds a delivery and derives the right status', () => {
  // Practice 3 is due 2026-12-12: a delivery on the 1st is on-time, on the
  // 20th is late.
  assert.equal(cellStatus(markDelivery(data, 1, 3, '2026-12-01'), 1, 3), 'on-time');
  assert.equal(cellStatus(markDelivery(data, 1, 3, '2026-12-20'), 1, 3), 'late');
});

test('markDelivery returns a new object and never modifies its input', () => {
  const before = structuredClone(data);
  const result = markDelivery(data, 1, 3, '2026-12-01');

  // The input object is untouched: same deliveries, same content.
  assert.equal(data.deliveries.length, 3);
  assert.deepEqual(data, before);

  // The result is a fresh object with the delivery added.
  assert.notEqual(result, data);
  assert.equal(result.deliveries.length, 4);
  assert.deepEqual(result.deliveries.at(-1), { studentId: 1, practiceId: 3, date: '2026-12-01' });
});

test('markDelivery throws Error("404") for an unknown studentId or practiceId', () => {
  assert.equal(thrownMessage(() => markDelivery(data, 99, 1, '2026-12-01')), '404');
  assert.equal(thrownMessage(() => markDelivery(data, 1, 99, '2026-12-01')), '404');
});

test('markDelivery throws Error("409") when the cell already has a delivery', () => {
  assert.equal(thrownMessage(() => markDelivery(data, 1, 1, '2026-10-14')), '409');
});

test('markDelivery throws Error("400") for a missing or invalid date', () => {
  for (const date of ['', '2026-13-45', '2026-02-30', '15/10/2026', undefined]) {
    assert.equal(
      thrownMessage(() => markDelivery(data, 1, 3, date)),
      '400',
      `expected Error("400") for date ${JSON.stringify(date)}`,
    );
  }
});

// --- undoDelivery -----------------------------------------------------------

test('undoDelivery removes the delivery and the cell goes back to "pending"', () => {
  const result = undoDelivery(data, 1, 2);
  assert.equal(cellStatus(result, 1, 2), 'pending');
  assert.equal(result.deliveries.length, 2);
  assert.equal(
    result.deliveries.some((delivery) => delivery.studentId === 1 && delivery.practiceId === 2),
    false,
    'the undone delivery is gone',
  );

  // The other deliveries of the same student are still there.
  assert.equal(cellStatus(result, 1, 1), 'on-time');
  assert.equal(cellStatus(result, 1, 4), 'on-time');
});

test('undoDelivery returns a new object and never modifies its input', () => {
  const before = structuredClone(data);
  const result = undoDelivery(data, 1, 1);

  // The input object and its deliveries array are untouched.
  assert.deepEqual(data, before);
  assert.equal(data.deliveries.length, 3);
  assert.equal(cellStatus(data, 1, 1), 'on-time');

  // The result is a fresh object with a fresh deliveries array.
  assert.notEqual(result, data);
  assert.notEqual(result.deliveries, data.deliveries);
  assert.equal(result.deliveries.length, 2);
});

test('undoDelivery throws Error("404") for an unknown student, an unknown practice or an empty cell', () => {
  assert.equal(thrownMessage(() => undoDelivery(data, 99, 1)), '404'); // unknown student
  assert.equal(thrownMessage(() => undoDelivery(data, 1, 99)), '404'); // unknown practice
  assert.equal(thrownMessage(() => undoDelivery(data, 1, 3)), '404'); // cell with no delivery
});

test('undoDelivery leaves cellStatus and renderCellText untouched for the other cells', () => {
  const result = undoDelivery(data, 1, 4);
  assert.equal(cellStatus(result, 1, 2), 'late');
  assert.equal(cellStatus(result, 1, 3), 'pending');
  assert.equal(renderCellText(cellStatus(result, 1, 2)), 'Tard');
  assert.equal(renderCellText(cellStatus(result, 1, 4)), 'Pendent');
});

// --- addStudent -------------------------------------------------------------

// A second data object with three students, so the auto-incremented id and the
// cascade delete can be tested while other students keep their deliveries.
const classData = {
  practices: data.practices,
  students: [
    { id: 1, name: 'A', group: 'G1' },
    { id: 2, name: 'B', group: 'G1' },
    { id: 3, name: 'C', group: 'G2' },
  ],
  deliveries: [
    { studentId: 1, practiceId: 1, date: '2026-10-14' },
    { studentId: 2, practiceId: 1, date: '2026-10-21' },
    { studentId: 2, practiceId: 2, date: '2026-11-12' },
    { studentId: 3, practiceId: 4, date: '2026-12-01' },
  ],
};

test('addStudent adds a student with the next auto-incremented id', () => {
  const result = addStudent(classData, 'Dora Mas', '1r BAT B');
  const added = result.students.at(-1);
  assert.deepEqual(added, { id: 4, name: 'Dora Mas', group: '1r BAT B' });
  assert.equal(result.students.length, 4);
});

test('addStudent does not reuse the id of a deleted student', () => {
  // Deleting student 2 leaves ids 1 and 3: the next id is 4, not 2.
  const result = addStudent(deleteStudent(classData, 2), 'Dora Mas', '1r BAT B');
  assert.equal(result.students.at(-1).id, 4);
  assert.equal(result.students.some((student) => student.id === 2), false);
});

test('addStudent throws Error("400") for a missing or empty name', () => {
  for (const name of ['', '   ', undefined, null]) {
    assert.equal(
      thrownMessage(() => addStudent(classData, name, '1r BAT A')),
      '400',
      `expected Error("400") for name ${JSON.stringify(name)}`,
    );
  }
});

test('addStudent returns a new object and never modifies its input', () => {
  const before = structuredClone(classData);
  const result = addStudent(classData, 'Dora Mas', '1r BAT B');

  assert.deepEqual(classData, before);
  assert.notEqual(result, classData);
  assert.notEqual(result.students, classData.students);
  assert.equal(result.students.length, 4);
});

// --- renameStudent ----------------------------------------------------------

test('renameStudent updates the name and the group', () => {
  const result = renameStudent(classData, 2, 'Beatriu Soler', '1r BAT B');
  const renamed = result.students.find((student) => student.id === 2);
  assert.deepEqual(renamed, { id: 2, name: 'Beatriu Soler', group: '1r BAT B' });

  // The other students are untouched.
  assert.deepEqual(result.students.find((student) => student.id === 1), classData.students[0]);
  assert.deepEqual(result.students.find((student) => student.id === 3), classData.students[2]);
});

test('renameStudent keeps the current group when the body carries none', () => {
  const result = renameStudent(classData, 2, 'Beatriu Soler');
  assert.equal(result.students.find((student) => student.id === 2).group, 'G1');
});

test('renameStudent throws Error("404") for an unknown id', () => {
  assert.equal(thrownMessage(() => renameStudent(classData, 99, 'Beatriu Soler', 'G')), '404');
});

test('renameStudent throws Error("400") for a missing or empty name', () => {
  for (const name of ['', '   ', undefined, null]) {
    assert.equal(
      thrownMessage(() => renameStudent(classData, 2, name, 'G')),
      '400',
      `expected Error("400") for name ${JSON.stringify(name)}`,
    );
  }
});

test('renameStudent returns a new object and never modifies its input', () => {
  const before = structuredClone(classData);
  const result = renameStudent(classData, 2, 'Beatriu Soler', '1r BAT B');

  assert.deepEqual(classData, before);
  assert.notEqual(result, classData);
  assert.notEqual(result.students, classData.students);
  assert.equal(result.students.find((student) => student.id === 2).name, 'Beatriu Soler');
});

// --- deleteStudent ----------------------------------------------------------

test('deleteStudent removes the student and every delivery of that student', () => {
  const result = deleteStudent(classData, 2);

  assert.equal(result.students.some((student) => student.id === 2), false);
  assert.equal(
    result.deliveries.some((delivery) => delivery.studentId === 2),
    false,
    'all deliveries of the deleted student are gone',
  );

  // The other students and their deliveries are untouched.
  assert.deepEqual(result.students, [classData.students[0], classData.students[2]]);
  assert.equal(
    result.deliveries.some((delivery) => delivery.studentId === 1 && delivery.practiceId === 1),
    true,
  );
  assert.equal(
    result.deliveries.some((delivery) => delivery.studentId === 3 && delivery.practiceId === 4),
    true,
  );
  assert.equal(result.deliveries.length, 2);
});

test('deleteStudent throws Error("404") for an unknown id', () => {
  assert.equal(thrownMessage(() => deleteStudent(classData, 99)), '404');
});

test('deleteStudent returns a new object and never modifies its input', () => {
  const before = structuredClone(classData);
  const result = deleteStudent(classData, 2);

  assert.deepEqual(classData, before);
  assert.equal(classData.students.length, 3);
  assert.equal(classData.deliveries.length, 4);
  assert.notEqual(result, classData);
  assert.notEqual(result.deliveries, classData.deliveries);
});

// --- addPractice ------------------------------------------------------------

// A data object with three practices, where practice 2 has two deliveries and
// practice 3 has one, so the cascade delete can be checked against the
// deliveries that must survive.
const practiceData = {
  practices: [
    { id: 1, title: 'Xifres significatives', dueDate: '2026-10-15' },
    { id: 2, title: 'Titració àcid-base', dueDate: '2026-11-10' },
    { id: 3, title: 'Moviment parabòlic', dueDate: '2026-12-12' },
  ],
  students: [
    { id: 1, name: 'A', group: 'G1' },
    { id: 2, name: 'B', group: 'G1' },
  ],
  deliveries: [
    { studentId: 1, practiceId: 1, date: '2026-10-14' },
    { studentId: 1, practiceId: 2, date: '2026-11-12' },
    { studentId: 2, practiceId: 2, date: '2026-11-09' },
    { studentId: 2, practiceId: 3, date: '2026-11-25' },
  ],
};

test('addPractice adds a practice with the next auto-incremented id', () => {
  const result = addPractice(practiceData, 'Nova pràctica', '2027-01-10');
  assert.deepEqual(result.practices.at(-1), {
    id: 4,
    title: 'Nova pràctica',
    dueDate: '2027-01-10',
  });
  assert.equal(result.practices.length, 4);
  // The existing practices and the deliveries are kept as they were.
  assert.deepEqual(result.practices.slice(0, 3), practiceData.practices);
  assert.deepEqual(result.deliveries, practiceData.deliveries);
});

test('addPractice does not reuse the id of a deleted practice', () => {
  // Deleting practice 2 leaves ids 1 and 3: the next id is 4, not 2.
  const result = addPractice(deletePractice(practiceData, 2), 'Nova pràctica', '2027-01-10');
  assert.equal(result.practices.at(-1).id, 4);
  assert.equal(result.practices.some((practice) => practice.id === 2), false);
});

test('addPractice throws Error("400") for a missing or empty title', () => {
  for (const title of ['', '   ', undefined, null]) {
    assert.equal(
      thrownMessage(() => addPractice(practiceData, title, '2027-01-10')),
      '400',
      `expected Error("400") for title ${JSON.stringify(title)}`,
    );
  }
});

test('addPractice throws Error("400") for a missing or malformed dueDate', () => {
  for (const dueDate of ['', '2026-13-45', '2026-02-30', '15/10/2026', undefined, null]) {
    assert.equal(
      thrownMessage(() => addPractice(practiceData, 'Nova pràctica', dueDate)),
      '400',
      `expected Error("400") for dueDate ${JSON.stringify(dueDate)}`,
    );
  }
});

test('addPractice returns a new object and never modifies its input', () => {
  const before = structuredClone(practiceData);
  const result = addPractice(practiceData, 'Nova pràctica', '2027-01-10');

  assert.deepEqual(practiceData, before);
  assert.equal(practiceData.practices.length, 3);
  assert.notEqual(result, practiceData);
  assert.notEqual(result.practices, practiceData.practices);
  assert.equal(result.practices.length, 4);
});

// --- renamePractice ---------------------------------------------------------

test('renamePractice updates the title and the dueDate', () => {
  const result = renamePractice(practiceData, 2, 'Titració nova', '2026-11-20');
  assert.deepEqual(
    result.practices.find((practice) => practice.id === 2),
    { id: 2, title: 'Titració nova', dueDate: '2026-11-20' },
  );

  // The other practices are untouched.
  assert.deepEqual(result.practices.find((practice) => practice.id === 1), practiceData.practices[0]);
  assert.deepEqual(result.practices.find((practice) => practice.id === 3), practiceData.practices[2]);
});

test('renamePractice throws Error("404") for an unknown id', () => {
  assert.equal(
    thrownMessage(() => renamePractice(practiceData, 99, 'Titració nova', '2026-11-20')),
    '404',
  );
});

test('renamePractice throws Error("400") for a missing or empty title or a malformed date', () => {
  for (const title of ['', '   ', undefined, null]) {
    assert.equal(
      thrownMessage(() => renamePractice(practiceData, 2, title, '2026-11-20')),
      '400',
      `expected Error("400") for title ${JSON.stringify(title)}`,
    );
  }
  for (const dueDate of ['', '2026-13-45', '2026-02-30', '15/10/2026', undefined, null]) {
    assert.equal(
      thrownMessage(() => renamePractice(practiceData, 2, 'Titració nova', dueDate)),
      '400',
      `expected Error("400") for dueDate ${JSON.stringify(dueDate)}`,
    );
  }
});

test('renamePractice returns a new object and never modifies its input', () => {
  const before = structuredClone(practiceData);
  const result = renamePractice(practiceData, 2, 'Titració nova', '2026-11-20');

  assert.deepEqual(practiceData, before);
  assert.notEqual(result, practiceData);
  assert.notEqual(result.practices, practiceData.practices);
  assert.deepEqual(
    result.practices.find((practice) => practice.id === 2),
    { id: 2, title: 'Titració nova', dueDate: '2026-11-20' },
  );
});

// --- deletePractice ---------------------------------------------------------

test('deletePractice removes the practice and every delivery of that practice', () => {
  const result = deletePractice(practiceData, 2);

  assert.equal(result.practices.some((practice) => practice.id === 2), false);
  assert.equal(
    result.deliveries.some((delivery) => delivery.practiceId === 2),
    false,
    'all deliveries of the deleted practice are gone',
  );

  // The other practices and their deliveries are untouched.
  assert.deepEqual(result.practices, [practiceData.practices[0], practiceData.practices[2]]);
  assert.deepEqual(result.deliveries, [
    { studentId: 1, practiceId: 1, date: '2026-10-14' },
    { studentId: 2, practiceId: 3, date: '2026-11-25' },
  ]);
});

test('deletePractice throws Error("404") for an unknown id', () => {
  assert.equal(thrownMessage(() => deletePractice(practiceData, 99)), '404');
});

test('deletePractice returns a new object and never modifies its input', () => {
  const before = structuredClone(practiceData);
  const result = deletePractice(practiceData, 2);

  assert.deepEqual(practiceData, before);
  assert.equal(practiceData.practices.length, 3);
  assert.equal(practiceData.deliveries.length, 4);
  assert.notEqual(result, practiceData);
  assert.notEqual(result.practices, practiceData.practices);
  assert.notEqual(result.deliveries, practiceData.deliveries);
});

// --- studentTotals ----------------------------------------------------------

test('studentTotals counts on-time as delivered, late as late and the rest as pending', () => {
  // Student 1 delivers practice 1 on time, practice 2 late and practice 4 on
  // time, and leaves practice 3 empty.
  assert.deepEqual(studentTotals(data, 1), { delivered: 2, late: 1, pending: 1 });
});

test('studentTotals of a student with no deliveries is all pending', () => {
  // Student 2 has no deliveries at all, so every practice is pending.
  const totals = studentTotals(data, 2);
  assert.deepEqual(totals, {
    delivered: 0,
    late: 0,
    pending: data.practices.length,
  });
});

test('studentTotals never modifies its input', () => {
  const before = structuredClone(data);
  studentTotals(data, 1);
  studentTotals(data, 99);
  assert.deepEqual(data, before);
});

test('studentTotals of an unknown student counts every practice as pending', () => {
  assert.deepEqual(studentTotals(data, 99), {
    delivered: 0,
    late: 0,
    pending: data.practices.length,
  });
});

// --- practiceStats ----------------------------------------------------------

test('practiceStats percentage is the whole-number share of students with a delivery', () => {
  // classData: three students. Practice 1 is delivered by two of them (67%),
  // practice 2 by one (33%) and practice 3 by none.
  assert.equal(practiceStats(classData, 1, '2026-10-10').percentage, 67);
  assert.equal(practiceStats(classData, 2, '2026-10-10').percentage, 33);
  assert.equal(practiceStats(classData, 3, '2026-10-10').percentage, 0);
});

test('practiceStats percentage is 0 when there are no students', () => {
  const empty = { practices: data.practices, students: [], deliveries: [] };
  assert.equal(practiceStats(empty, 1, '2026-10-10').percentage, 0);
});

test('practiceStats counts the UTC calendar days from today to the dueDate', () => {
  // Practice 1 is due 2026-10-15.
  assert.equal(practiceStats(data, 1, '2026-10-10').daysRemaining, 5);
  assert.equal(practiceStats(data, 1, '2026-09-15').daysRemaining, 30);
});

test('practiceStats clamps the days remaining at 0 once the deadline has passed', () => {
  // On the deadline day there are no days left; afterwards it stays at 0.
  assert.equal(practiceStats(data, 1, '2026-10-15').daysRemaining, 0);
  assert.equal(practiceStats(data, 1, '2026-10-20').daysRemaining, 0);
});

test('practiceStats counts days as UTC calendar days, not local ones', () => {
  // These two timestamps are 25 hours apart but on consecutive UTC days
  // (the 15th and the 16th); a local-time difference would answer 1 only in
  // some time zones. The UTC day count is always 1.
  const utcData = {
    practices: [{ id: 1, title: 'P1', dueDate: '2026-10-16T01:00:00Z' }],
    students: [{ id: 1, name: 'A', group: 'G' }],
    deliveries: [],
  };
  assert.equal(practiceStats(utcData, 1, '2026-10-15T23:00:00Z').daysRemaining, 1);
});

test('practiceStats never modifies its input', () => {
  const before = structuredClone(classData);
  practiceStats(classData, 1, '2026-10-10');
  practiceStats(classData, 99, '2026-10-10');
  assert.deepEqual(classData, before);
});

test('practiceStats of an unknown practice answers zeros without throwing', () => {
  assert.deepEqual(practiceStats(data, 99, '2026-10-10'), { percentage: 0, daysRemaining: 0 });
});

// --- filterStudents ---------------------------------------------------------

const studentList = [
  { id: 1, name: 'Anna Puig', group: '1r BAT A' },
  { id: 2, name: 'Bernat Soler', group: '1r BAT B' },
  { id: 3, name: 'Laia Ferrer', group: '1r BAT A' },
  { id: 4, name: 'Marc Vilà', group: '1r BAT B' },
];

test('filterStudents matches a case-insensitive substring of the name', () => {
  assert.deepEqual(filterStudents(studentList, 'anna'), [studentList[0]]);
  assert.deepEqual(filterStudents(studentList, 'PUIG'), [studentList[0]]);
  // A substring in the middle of the name also matches.
  assert.deepEqual(filterStudents(studentList, 'errer'), [studentList[2]]);
});

test('filterStudents ignores surrounding spaces in the query', () => {
  assert.deepEqual(filterStudents(studentList, '  anna  '), [studentList[0]]);
});

test('filterStudents preserves the original order of the matches', () => {
  assert.deepEqual(filterStudents(studentList, 'r'), [
    studentList[1],
    studentList[2],
    studentList[3],
  ]);
});

test('filterStudents returns every student in order for an empty or whitespace-only query', () => {
  for (const query of [undefined, null, '', '   ', ' \t\n ']) {
    const result = filterStudents(studentList, query);
    assert.deepEqual(result, studentList);
    assert.notEqual(result, studentList, 'the result is a new array');
  }
});

test('filterStudents returns an empty array when no student matches', () => {
  assert.deepEqual(filterStudents(studentList, 'zzz'), []);
});

test('filterStudents never modifies its input array or the student objects', () => {
  const students = structuredClone(studentList);
  const before = structuredClone(students);

  filterStudents(students, 'anna');
  filterStudents(students, '');
  filterStudents(students, 'zzz');

  assert.deepEqual(students, before);
  assert.deepEqual(students[0], studentList[0]);
});
