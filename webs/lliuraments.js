// Pure, dependency-free logic for the Lliuraments grid.
// No DOM and no fetch here: this module is imported by the browser page and
// by the Node test suite. Dates are always compared as UTC calendar days.

// The UTC calendar day (a UTC-midnight timestamp) a date falls on, derived
// from its UTC calendar date so the comparison never depends on the machine's
// local time zone. Accepts a "YYYY-MM-DD" string, a full "YYYY-MM-DDTHH:MM:SS"
// / ISO timestamp string, or a Date.
function toUtcDay(value) {
  if (value instanceof Date) return Math.floor(value.getTime() / 86_400_000);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (match) return Number(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const parsed = new Date(value);
  return Math.floor(parsed.getTime() / 86_400_000);
}

// The delivery for a student + practice pair, or undefined.
//
// The first argument is the full data object (`{ practices, deliveries }`) as
// served by GET /api/data, or a bare array of deliveries (`[{ studentId,
// practiceId, date }]`). A practice's `dueDate` — needed to tell "late" from
// "on-time" — is only present on a full data object, so a bare array can never
// resolve a due date (see cellStatus).
function findDelivery(source, studentId, practiceId) {
  const deliveries = Array.isArray(source) ? source : (source && source.deliveries) || [];
  return deliveries.find(
    (delivery) => delivery.studentId === studentId && delivery.practiceId === practiceId,
  );
}

// The practice for a practiceId, or undefined. A bare deliveries array carries
// no practices, so this returns undefined for that input.
function findPractice(source, practiceId) {
  const practices = source && Array.isArray(source.practices) ? source.practices : [];
  return practices.find((practice) => practice.id === practiceId);
}

// The status of one cell: "late" | "on-time" | "pending".
// - no delivery for the pair -> "pending"
// - delivery date after the practice dueDate (UTC calendar days) -> "late"
// - delivery date on or before the dueDate -> "on-time"
//
// A due date is only available when `source` is a full data object. When it is
// a bare deliveries array there is no due date to compare against, so a
// delivery is reported as "on-time" (it is not "pending", but its lateness
// cannot be derived). The grid always passes the full data object, so this
// branch is only reachable from direct calls that omit the practices.
export function cellStatus(source, studentId, practiceId) {
  const delivery = findDelivery(source, studentId, practiceId);
  if (!delivery) return 'pending';

  const practice = findPractice(source, practiceId);
  if (!practice || !practice.dueDate) return 'on-time';

  const delivered = toUtcDay(delivery.date);
  const due = toUtcDay(practice.dueDate);
  return delivered > due ? 'late' : 'on-time';
}

// The Catalan label shown in a cell for a given status.
export function renderCellText(status) {
  if (status === 'late') return 'Tard';
  if (status === 'on-time') return 'Lliurat';
  return 'Pendent';
}

// A student's totals across every practice, derived with cellStatus so a row's
// summary always agrees with its cells: an "on-time" delivery counts as
// delivered, a "late" one as late, and every other practice as pending (so a
// student with no deliveries is { delivered: 0, late: 0, pending: <number of
// practices> }). An unknown student id is all pending. Never modifies `data`.
export function studentTotals(data, studentId) {
  const practices = (data && data.practices) || [];
  const totals = { delivered: 0, late: 0, pending: 0 };

  for (const practice of practices) {
    const status = cellStatus(data, studentId, practice.id);
    if (status === 'on-time') totals.delivered += 1;
    else if (status === 'late') totals.late += 1;
    else totals.pending += 1;
  }

  return totals;
}

// A practice's statistics: the whole-number percentage of students that have a
// delivery for it (0 when there are no students) and the number of UTC
// calendar days from `today` to its dueDate, clamped at 0 once the deadline has
// passed. An unknown practice, or one without a dueDate, counts 0 days. Never
// modifies `data`.
export function practiceStats(data, practiceId, today) {
  const students = (data && data.students) || [];
  const deliveries = (data && data.deliveries) || [];
  const practice = findPractice(data, practiceId);

  const delivered = students.filter((student) =>
    deliveries.some(
      (delivery) => delivery.studentId === student.id && delivery.practiceId === practiceId,
    ),
  ).length;
  const percentage =
    students.length === 0 ? 0 : Math.round((delivered / students.length) * 100);

  let daysRemaining = 0;
  if (practice && practice.dueDate) {
    const days = Math.round((toUtcDay(practice.dueDate) - toUtcDay(today)) / 86_400_000);
    daysRemaining = Number.isFinite(days) && days > 0 ? days : 0;
  }

  return { percentage, daysRemaining };
}

// True only for a real calendar day written exactly as "YYYY-MM-DD". Rejects a
// wrong shape (e.g. "2026-13-45", "15/10/2026", "") and an impossible day such
// as "2026-02-30", so a malformed date never reaches the grid or the data file.
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// A NEW data object with a delivery added for the (studentId, practiceId) cell
// on `date`. The input object is never modified: the result is a fresh object
// with a fresh deliveries array. Throws an Error whose message is the HTTP
// status the API should answer:
//   "400" when `date` is missing or not a real YYYY-MM-DD calendar day
//   "404" when studentId or practiceId is not present in the data
//   "409" when that cell already has a delivery (a cell can only be marked once)
// Shared by the browser page and server.js so both agree on what is valid.
export function markDelivery(data, studentId, practiceId, date) {
  if (!isValidDate(date)) throw new Error('400');

  const students = (data && data.students) || [];
  const practices = (data && data.practices) || [];
  const deliveries = (data && data.deliveries) || [];

  const student = students.find((entry) => entry.id === studentId);
  const practice = practices.find((entry) => entry.id === practiceId);
  if (!student || !practice) throw new Error('404');

  const existing = deliveries.find(
    (delivery) => delivery.studentId === studentId && delivery.practiceId === practiceId,
  );
  if (existing) throw new Error('409');

  return {
    ...data,
    deliveries: [...deliveries, { studentId, practiceId, date }],
  };
}

// True only for a student name that is a string with at least one non-space
// character. A missing name, "" and "   " are all invalid, so a nameless
// student can never reach the data file. Shared by addStudent and
// renameStudent.
function isValidName(name) {
  return typeof name === 'string' && name.trim().length > 0;
}

// A student's group as stored in the data file: the trimmed string, or an empty
// string when the body carries no group. Keeps every student object shaped the
// same way ({ id, name, group }).
function normalizeGroup(group) {
  return typeof group === 'string' ? group.trim() : '';
}

// A NEW data object with a student added under the next auto-incremented id
// (the highest existing id + 1, so a deleted id is never handed out again while
// a higher one exists). The input object is never modified. Throws an Error
// whose message is the HTTP status the API should answer:
//   "400" when `name` is missing or empty
// Shared by the browser page and server.js so both agree on what is valid.
export function addStudent(data, name, group) {
  if (!isValidName(name)) throw new Error('400');

  const students = (data && data.students) || [];
  const nextId = students.reduce((max, student) => Math.max(max, student.id), 0) + 1;

  return {
    ...data,
    students: [
      ...students,
      { id: nextId, name: name.trim(), group: normalizeGroup(group) },
    ],
  };
}

// A NEW data object with the student `id` renamed: its `name` becomes `name`
// (trimmed) and its `group` becomes `group` when the body carries one, keeping
// the current group otherwise. The input object is never modified. Throws an
// Error whose message is the HTTP status the API should answer:
//   "400" when `name` is missing or empty
//   "404" when no student has that id
// Shared by the browser page and server.js so both agree on what is valid.
export function renameStudent(data, id, name, group) {
  if (!isValidName(name)) throw new Error('400');

  const students = (data && data.students) || [];
  const index = students.findIndex((student) => student.id === id);
  if (index === -1) throw new Error('404');

  const current = students[index];
  const updated = {
    ...current,
    name: name.trim(),
    group: typeof group === 'string' ? group.trim() : current.group,
  };

  return {
    ...data,
    students: [...students.slice(0, index), updated, ...students.slice(index + 1)],
  };
}

// A NEW data object with the student `id` and every delivery of that student
// removed (cascade, so no orphan delivery rows are left). The input object is
// never modified. Throws an Error whose message is the HTTP status the API
// should answer:
//   "404" when no student has that id
// Shared by the browser page and server.js so both agree on what is valid.
export function deleteStudent(data, id) {
  const students = (data && data.students) || [];
  const deliveries = (data && data.deliveries) || [];

  const index = students.findIndex((student) => student.id === id);
  if (index === -1) throw new Error('404');

  return {
    ...data,
    students: [...students.slice(0, index), ...students.slice(index + 1)],
    deliveries: deliveries.filter((delivery) => delivery.studentId !== id),
  };
}

// A NEW data object with the delivery for the (studentId, practiceId) cell
// removed. The input object is never modified: the result is a fresh object
// with a fresh deliveries array. Throws an Error whose message is the HTTP
// status the API should answer:
//   "404" when studentId or practiceId is not present in the data, or when that
//         cell has no delivery to undo
// Shared by the browser page and server.js so both agree on what is valid.
export function undoDelivery(data, studentId, practiceId) {
  const students = (data && data.students) || [];
  const practices = (data && data.practices) || [];
  const deliveries = (data && data.deliveries) || [];

  const student = students.find((entry) => entry.id === studentId);
  const practice = practices.find((entry) => entry.id === practiceId);
  if (!student || !practice) throw new Error('404');

  // Remove only the first matching delivery, the same one findDelivery
  // resolves for that cell.
  const index = deliveries.findIndex(
    (delivery) => delivery.studentId === studentId && delivery.practiceId === practiceId,
  );
  if (index === -1) throw new Error('404');

  return {
    ...data,
    deliveries: [...deliveries.slice(0, index), ...deliveries.slice(index + 1)],
  };
}

// True only for a practice title: a string with at least one non-space
// character. A missing title, "" and "   " are all invalid, so a practice
// without a title can never reach the data file. Shared by addPractice and
// renamePractice.
function isValidTitle(title) {
  return typeof title === 'string' && title.trim().length > 0;
}

// A NEW data object with a practice added under the next auto-incremented id
// (the highest existing id + 1, so a deleted id is never handed out again while
// a higher one exists). The input object is never modified. Throws an Error
// whose message is the HTTP status the API should answer:
//   "400" when `title` is missing or empty, or `dueDate` is missing or not a
//         real YYYY-MM-DD calendar day
// Shared by the browser page and server.js so both agree on what is valid.
export function addPractice(data, title, dueDate) {
  if (!isValidTitle(title) || !isValidDate(dueDate)) throw new Error('400');

  const practices = (data && data.practices) || [];
  const nextId = practices.reduce((max, practice) => Math.max(max, practice.id), 0) + 1;

  return {
    ...data,
    practices: [...practices, { id: nextId, title: title.trim(), dueDate }],
  };
}

// A NEW data object with the practice `id` updated: its `title` becomes `title`
// (trimmed) and its `dueDate` becomes `dueDate`. The input object is never
// modified. Throws an Error whose message is the HTTP status the API should
// answer:
//   "400" when `title` is missing or empty, or `dueDate` is missing or not a
//         real YYYY-MM-DD calendar day
//   "404" when no practice has that id
// Shared by the browser page and server.js so both agree on what is valid.
export function renamePractice(data, id, title, dueDate) {
  if (!isValidTitle(title) || !isValidDate(dueDate)) throw new Error('400');

  const practices = (data && data.practices) || [];
  const index = practices.findIndex((practice) => practice.id === id);
  if (index === -1) throw new Error('404');

  const updated = { ...practices[index], title: title.trim(), dueDate };

  return {
    ...data,
    practices: [...practices.slice(0, index), updated, ...practices.slice(index + 1)],
  };
}

// A NEW data object with the practice `id` and every delivery of that practice
// removed (cascade, so no orphan delivery rows are left). The input object is
// never modified. Throws an Error whose message is the HTTP status the API
// should answer:
//   "404" when no practice has that id
// Shared by the browser page and server.js so both agree on what is valid.
export function deletePractice(data, id) {
  const practices = (data && data.practices) || [];
  const deliveries = (data && data.deliveries) || [];

  const index = practices.findIndex((practice) => practice.id === id);
  if (index === -1) throw new Error('404');

  return {
    ...data,
    practices: [...practices.slice(0, index), ...practices.slice(index + 1)],
    deliveries: deliveries.filter((delivery) => delivery.practiceId !== id),
  };
}

// A NEW array with the students whose `name` contains `query` as a substring,
// compared case-insensitively after trimming `query`, in their original order.
// A missing, empty or whitespace-only query returns every student in the
// original order; no match returns an empty array. The input array and its
// student objects are never modified. Used by the page to filter the grid rows.
export function filterStudents(students, query) {
  const list = Array.isArray(students) ? students : [];
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (needle === '') return [...list];

  return list.filter((student) =>
    String((student && student.name) || '').toLowerCase().includes(needle),
  );
}
