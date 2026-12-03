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
