# T02 · Mark a delivery

Depends on: T01 (read-only grid)

## Goal

Let the teacher mark a delivery by picking a date in a date picker inside an empty cell; the cell immediately shows Lliurat or Tard depending on the deadline and is then locked against further edits.

## Context

The grid from T01 is rendered from `GET /api/data`. A marking is saved by calling `POST /api/deliveries` with the JSON body `{ "studentId": <id>, "practiceId": <id>, "date": "YYYY-MM-DD" }`; dates are stored as `YYYY-MM-DD` and displayed as `DD/MM/AAAA`. A successful write answers `200` with the full updated data object, and the page re-renders the grid from that response without reloading. A cell that already has a delivery is locked: the API answers `409` to a second marking of the same cell, and the page offers no control to edit a marked cell (undoing is T03's work).

## Do not

- No undo, delete or unlock of an existing delivery: that is T03.
- No changes to the students or practices lists or to their routes; only the deliveries of the current grid are affected.
- No third-party dependencies or date libraries (no moment.js, no date-fns); browser and Node built-ins only.
- No page reload to show the new status, and no editing controls on already-marked cells.

## Acceptance criteria

1. Server: `POST /api/deliveries` with the JSON body `{ "studentId": <id>, "practiceId": <id>, "date": "YYYY-MM-DD" }` answers `200` with the full updated data object and persists the delivery to the data file. A malformed body (missing or invalid `date`, missing `studentId` or `practiceId`) answers `400` with `{ "error": "missatge" }`; an unknown `studentId` or `practiceId` answers `404` with `{ "error": "…" }`; marking an already-marked cell answers `409` with `{ "error": "…" }`. In all three cases nothing is written to the data file.
2. Logic: `webs/lliuraments.js` exports `markDelivery(data, studentId, practiceId, date)` → a new data object with the delivery added (the input object is not modified) and throws `Error("404")` for an unknown `studentId` or `practiceId`, `Error("409")` when the cell already has a delivery, and `Error("400")` for a missing or invalid `date`. `cellStatus` and `renderCellText` from T01 keep working unchanged.
3. Page: an empty cell offers a date input (`<input type="date">`) and a button with the exact text `Desa`; a marked cell shows only the status text `Lliurat`, `Tard` or `Pendent` and the date as `DD/MM/AAAA`, with no control to change it. After `Desa` the grid is redrawn from the server response without reloading, so the cell immediately shows `Lliurat` or `Tard` and is locked. If the server answers an error or does not respond, the page shows the `error` message from the response, or `No s'ha pogut desar la entrega` when there is none, instead of going blank.
4. Tests: `npm test` passes and `tests/` contains unit tests for `markDelivery` (added delivery, `Error("404")` for unknown ids, `Error("409")` for an already-marked cell, `Error("400")` for a missing or invalid date, input object not modified) and API tests that start `createServer` on port 0 against a temporary copy of the data file and check `200` with the full updated object, `400`, `404` and `409` on `POST /api/deliveries`, and that a successful marking is persisted to the temporary data file.

## Tests

- `tests/lliuraments.test.mjs`: `markDelivery` — adds the delivery and derives the right status; throws `Error("404")` for an unknown `studentId` or `practiceId`; throws `Error("409")` when the cell already has a delivery; throws `Error("400")` for a missing or invalid `date`; never modifies its input.
- `tests/api.test.mjs`: `POST /api/deliveries` — `200` with the full updated object and the delivery persisted to the temporary data file; `400` for a missing or invalid `date`; `404` for an unknown `studentId` or `practiceId`; `409` for an already-marked cell; error responses write nothing.
