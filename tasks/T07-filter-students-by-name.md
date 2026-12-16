# T07 · Filter students by name

Depends on: T01 (read-only grid), T04 (manage students), T06 (stats and polish)

## Goal

Let the teacher filter the grid rows by student name through a search field, immediately showing only the matching students without reloading, changing the stored data or making additional API requests.

## Context

GitHub issue #1: "Filtrar la taula d'alumnes pel nom". The grid, students, practices, deliveries and totals are rendered from the data object returned by `GET /api/data` (T01–T06). The filter is visual only: it never modifies `data/lliuraments.json`, adds no API route and makes no extra request — the data already loaded is filtered in the browser. The matching logic must be a pure function in `webs/lliuraments.js`, shared by the page and the Node test suite like the rest of the app logic: a case-insensitive substring match on the student's `name`, with an empty or whitespace-only query returning every student in the original order, and never modifying its input. The filter field sits in the grid section, labelled `Filtra per nom` and associated with `<label for>`, so it works with the keyboard and screen readers; when no student matches, a clear message is shown. The page follows the `project-design` skill rules (accessible labels, visible focus, compact layout), and every piece of dynamic text is inserted with `textContent`, never `innerHTML`.

## Do not

- No new API routes and no changes to the server or to existing routes: filtering happens in the browser on the data already loaded with `GET /api/data`.
- No changes to the marking, undoing, adding, renaming or deleting of students and practices, nor to `studentTotals` or `practiceStats`: those belong to T02–T06.
- No filtering by group, practice or delivery status, and no sorting change: only the student's name is matched, and the original order is preserved.
- No third-party dependencies, frameworks or UI libraries; browser and Node built-ins only.
- No page reload to apply the filter, no extra `fetch` call, no filter state written to `data/lliuraments.json`, and no `innerHTML` for dynamic content.

## Acceptance criteria

1. Server: no new route is added; `GET /api/data` keeps answering `200` with the whole `{ "practices": [...], "students": [...], "deliveries": [...] }` object and every existing route keeps its behaviour and error codes unchanged. Filtering makes no API request and changes no file.
2. Logic: `webs/lliuraments.js` exports `filterStudents(students, query)` → a new array with the students whose `name` contains `query` as a substring, compared case-insensitively after trimming `query` (e.g. `"anna"` matches `"Anna Puig"`), preserving the original order; a missing, empty or whitespace-only query returns all students in their original order, and no match returns `[]`. The input array and its student objects are never modified. `cellStatus`, `renderCellText`, `studentTotals`, `practiceStats`, `markDelivery`, `addStudent`, `renameStudent`, `deleteStudent`, `undoDelivery`, `addPractice`, `renamePractice` and `deletePractice` keep working unchanged.
3. Page: the grid section has a text field whose label is exactly `Filtra per nom`, associated with its input via `<label for>`, usable with the keyboard. Typing in it filters the rows immediately on the `input` event using `filterStudents`, without reloading the page and without any additional API request: only the rows of students whose name matches the text are shown, updating as the text changes. Clearing the field shows every student again in the original order. When no student matches, the page shows the exact message `Cap alumne coincideix amb el filtre`. Filtered rows keep all practice columns, cell statuses and the student's totals, and the practice header statistics are still computed over all students; the filter never modifies the data, the add forms or the edit and delete actions. With a filter active, adding, renaming or deleting a student redraws the grid from the server response and reapplies the current filter text so the visible rows match the active query. All dynamic text is inserted with `textContent`, never `innerHTML`.
4. Tests: `npm test` passes and `tests/lliuraments.test.mjs` contains unit tests for `filterStudents` (substring matching without case sensitivity, trimming, original order preserved, empty or whitespace-only query returning all students, no match returning `[]`, input object not modified) and every existing test keeps passing.

## Tests

- `tests/lliuraments.test.mjs`: `filterStudents` — returns the students whose `name` contains the query as a substring, case-insensitively and ignoring surrounding spaces in the query (e.g. `"anna"` matches `"Anna Puig"`), in their original order; an empty or whitespace-only query returns all students in their original order; no match returns an empty array; never modifies its input array or its student objects.
- No new API tests: no server route or data format changes; the existing `tests/api.test.mjs` suite keeps passing untouched and `data/lliuraments.json` is never touched.
