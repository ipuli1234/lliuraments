import test from 'node:test';
import assert from 'node:assert/strict';

import { cellStatus, markDelivery, renderCellText, undoDelivery } from '../webs/lliuraments.js';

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
