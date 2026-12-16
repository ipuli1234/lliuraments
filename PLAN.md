# Plan: Lliuraments (delivery tracking for teachers)

## Objective

A single-user web app, with no login, that lets a teacher track homework delivery for a class. The main screen is a grid: one row per student, one column per practice. Each cell shows whether the student has delivered the practice **on time**, **late** or has it **pending**. The teacher can mark a delivery by picking a date; once marked, the cell is locked, and unlocking it requires a confirmation button. The teacher can also add, rename and delete students and practices. Each row shows the student's totals (delivered / late / pending); each column shows the delivery percentage and the days remaining until the deadline. It must look like a finished product: clean design, mobile-friendly, accessible.

**Stack:** HTML + CSS + vanilla JavaScript, zero dependencies, no build step. A small Node server (`server.js`, at the repo root, using only `node:http` and `node:fs`) serves the static site and a JSON API under `/api`, and persists data to `data/lliuraments.json`. Started with `npm start` at http://localhost:3000.

## Folder structure

```
server.js                  # HTTP server: static files + /api routes (Node built-in modules only: node:http, node:fs, node:path…)
package.json               # scripts: "start" (node server.js), "test" (node --test)
data/
  lliuraments.json         # the data file (seeded with example students/practices)
webs/
  index.html               # the single page
  styles.css               # the whole design
  main.js                  # DOM code: fetch calls, rendering, event handlers
  lliuraments.js           # pure app logic (status derivation, stats), shared with tests
tests/
  lliuraments.test.mjs     # unit tests for the pure logic
  api.test.mjs             # HTTP tests against the API with a temp data file
```

`webs/lliuraments.js` and the server's data layer are dependency-free ES modules importable from both the browser and `node:test`, so the logic is testable without a browser or a running server — that's the "logic separated from page and server" requirement. Nothing from `webs/` is ever placed at the repository root.

## Data model

`data/lliuraments.json`, one single JSON object with three lists:

```json
{
  "practices": [{ "id": 1, "title": "Xifres significatives", "dueDate": "2026-10-15" }],
  "students":  [{ "id": 1, "name": "Anna Puig", "group": "1r BAT A" }],
  "deliveries": [{ "studentId": 1, "practiceId": 1, "date": "2026-10-17" }]
}
```

- `id`s are auto-incremented integers (max existing id + 1), never reused after a delete.
- Dates are `YYYY-MM-DD` strings; comparisons are done on calendar days (UTC), never local time, to avoid off-by-one bugs.
- A delivery's status is **derived**, not stored: `date > dueDate` → late, `date ≤ dueDate` → on time, no delivery → pending.
- Deleting a student or a practice also deletes their deliveries (cascade), so no orphan rows exist.

## API (all JSON, under `/api`)

| Method & path | Effect |
|---|---|
| `GET /api/data` | the whole `{ practices, students, deliveries }` object |
| `POST /api/students` `{ name, group }` | create student (auto id) |
| `PUT /api/students/:id` `{ name, group }` | rename / change group |
| `DELETE /api/students/:id` | delete student + their deliveries |
| `POST /api/practices` `{ title, dueDate }` | create practice |
| `PUT /api/practices/:id` `{ title, dueDate }` | edit title / deadline |
| `DELETE /api/practices/:id` | delete practice + its deliveries |
| `POST /api/deliveries` `{ studentId, practiceId, date }` | mark a delivery |
| `DELETE /api/deliveries/:studentId/:practiceId` | undo a delivery |

Errors: `404` for unknown ids, `409` when marking an already-marked cell (this enforces the "locked once marked" rule at the API level, not just in the UI), `400` for malformed bodies (missing/invalid date, empty name/title). Every successful mutation rewrites the whole file atomically (write to temp file, then rename) and returns the fresh state, so the client can simply re-render.

## Testing strategy

**Automated (with `node --test`, nothing installed):**
- `tests/lliuraments.test.mjs`: on-time/late/pending derivation, including the boundary "delivered on the due date = on time"; per-student totals; per-practice delivery percentage; days-remaining calculation (past deadline → 0 or negative).
- `tests/api.test.mjs`: the server is started programmatically (`createServer` on port 0) against a **temporary copy** of the data file (never the real `data/lliuraments.json`), and each endpoint is tested over real HTTP: state retrieval, student/practice/delivery creation with auto-incremented ids, cascade delete of deliveries, 404/409/400 error cases, and that mutations are persisted to disk.

**Checked by hand (not automated):**
- Visual design, typography and colour coding of statuses (colour is never the only cue — an icon/letter accompanies it, for colour-blind users).
- Mobile layout (horizontal scroll of the grid, readable on a phone).
- Keyboard navigation and screen-reader labels (table headers, dialog for undo confirmation).
- The date-picker UX on a cell and the undo-confirmation dialog in a real browser.

## The six features, in build order

1. **Read-only grid:** the teacher opens http://localhost:3000 and sees the grid of students × practices rendered from `data/lliuraments.json` through the API, with each cell showing on time / late / pending — nothing can be edited yet.
2. **Mark a delivery:** the teacher clicks an empty cell, picks a date in a date picker, and the cell immediately shows on time or late depending on the deadline, and is then locked against further edits.
3. **Undo a delivery:** the teacher clicks a marked cell and confirms in a dialog, and the delivery is deleted and the cell goes back to pending (with a cancel option that changes nothing).
4. **Manage students:** the teacher adds a new student (name and group) and sees a new row, and can rename or delete a student (deletion asks for confirmation and also removes their deliveries).
5. **Manage practices:** the teacher adds a new practice (title and deadline) and sees a new column, and can edit or delete a practice (deletion asks for confirmation and also removes its deliveries).
6. **Stats and polish:** the teacher sees, on each row, the student's delivered/late/pending totals, and on each column, the delivery percentage and days remaining until the deadline, in a final design that is clean, mobile-friendly and accessible.

## Tasks

1:[done] — T01 · Read-only grid — `tasks/T01-read-only-grid.md`
2:[done] — T02 · Mark a delivery — `tasks/T02-mark-a-delivery.md` (depends on T01)
3:[done] — T03 · Undo a delivery — `tasks/T03-undo-a-delivery.md` (depends on T02)
4:[done] — T04 · Manage students — `tasks/T04-manage-students.md` (depends on T01)
5:[done] — T05 · Manage practices — `tasks/T05-manage-practices.md` (depends on T01)
6:[done] — T06 · Stats and polish — `tasks/T06-stats-and-polish.md` (depends on T03, T04, T05)
7:[done] — T07 · Filter students by name — `tasks/T07-filter-students-by-name.md` (depends on T01, T04, T06)
