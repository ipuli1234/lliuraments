# T06 · Stats and polish

Depends on: T03 (undo a delivery), T04 (manage students), T05 (manage practices)

## Goal

Show, on each row, the student's delivered / late / pending totals, and on each column, the delivery percentage and the days remaining until the deadline, in a final design that is clean, mobile-friendly and accessible.

## Context

All statistics are derived from the data object served by `GET /api/data`; nothing is stored and no new route is added. A student's totals count their deliveries with `cellStatus`: `"on-time"` → delivered, `"late"` → late, `"pending"` → pending. A practice's delivery percentage is the number of its students with a delivery over the total number of students, as a whole number; the days remaining is the difference in UTC calendar days between the practice's `dueDate` and today (UTC), clamped at 0 once the deadline has passed. The page follows every rule of the `project-design` skill: the table is compact (rows never taller than 56px), the first column is sticky while the table scrolls, below 700px the table becomes one card per student done in CSS only, colour is never the only cue for a status, and every interactive element has visible focus.

## Do not

- No new API routes and no changes to the behaviour of the existing ones: the statistics are computed on the page from `GET /api/data`.
- No changes to the marking, undoing, or the adding, renaming and deleting of students and practices: those belong to T02, T03, T04 and T05.
- No third-party dependencies, frameworks, chart libraries or CDN assets; browser and Node built-ins only.
- No page reload to show the new figures, and no statistics stored in `data/lliuraments.json`.

## Acceptance criteria

1. Server: no new route is added; `GET /api/data` keeps answering `200` with the whole `{ "practices": [...], "students": [...], "deliveries": [...] }` object and every existing route keeps its behaviour and error codes unchanged.
2. Logic: `webs/lliuraments.js` exports `studentTotals(data, studentId)` → `{ delivered, late, pending }` counting that student's deliveries as `"on-time"`, `"late"` and `"pending"` respectively (a student with no deliveries is `{ delivered: 0, late: 0, pending: <number of practices> }`), and `practiceStats(data, practiceId, today)` → `{ percentage, daysRemaining }` where `percentage` is the whole-number percentage of students that have a delivery for that practice (0 when there are no students) and `daysRemaining` is the number of UTC calendar days from `today` to the practice's `dueDate`, clamped to 0 when the deadline has passed. Both take the full data object and never modify it. `cellStatus`, `renderCellText`, `markDelivery`, `addStudent`, `renameStudent`, `deleteStudent`, `addPractice`, `renamePractice` and `deletePractice` keep working unchanged.
3. Page: the grid gains a last column whose header is the exact text `Total`, and each student row shows in it the exact texts `Lliurat: N`, `Tard: N` and `Pendent: N` (the student's totals, colour-coded with the same badges as the cells). Each practice header shows, below the title and the deadline, the exact texts `Lliurades: N%` and `Queden N dies`, or `Terminada` when the deadline has passed. Below 700px the table becomes one card per student in CSS only: the name cell takes the full width at the top with the totals below it, each practice cell is one line with its column title on the left (via `data-label`) and its content on the right, and the page never scrolls horizontally from 360px up. Every figure is inserted with `textContent`, never `innerHTML`.
4. Tests: `npm test` passes and `tests/` contains unit tests for `studentTotals` (delivered, late and pending counts, a student with no deliveries, input object not modified) and `practiceStats` (percentage with and without students, days remaining before and after the deadline, clamping at 0, input object not modified), and API tests that start `createServer` on port 0 against a temporary copy of the data file and check that `GET /api/data` still answers `200` with the full object and that no new route exists (an unknown `/api` route still answers `404` with `{ "error": "…" }`).

## Tests

- `tests/lliuraments.test.mjs`: `studentTotals` — counts `"on-time"` deliveries as delivered, `"late"` as late and the rest as pending; a student with no deliveries has `{ delivered: 0, late: 0, pending: <number of practices> }`; never modifies its input. `practiceStats` — `percentage` is the whole-number share of students with a delivery for the practice (0 when there are no students); `daysRemaining` counts UTC calendar days from `today` to the `dueDate` and is clamped to 0 once the deadline has passed; never modifies its input.
- `tests/api.test.mjs`: `GET /api/data` still answers `200` with the full `{ practices, students, deliveries }` object; an unknown `/api` route still answers `404` with `{ "error": "…" }` and writes nothing (no new route was added). All tests start `createServer` on port 0 with a temporary copy of the data file, use `fetch`, and close the server afterwards; `data/lliuraments.json` is never touched.