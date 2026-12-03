import test from 'node:test';
import assert from 'node:assert/strict';

import { cellStatus, renderCellText } from '../webs/lliuraments.js';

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
