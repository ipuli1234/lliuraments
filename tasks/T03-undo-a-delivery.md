# T03 · Undo a delivery

Depends on: T02 (mark a delivery)

## Goal

Let the teacher undo a delivery: clicking a marked cell opens a confirmation dialog, confirming deletes the delivery and the cell goes back to Pendent, and cancelling changes nothing.

## Context

A marked cell shows its status and date (T02). Undoing calls `DELETE /api/deliveries/:studentId/:practiceId`; a successful undo answers `200` with the full updated data object, and the page re-renders the grid from that response without reloading. The confirmation dialog must work with keyboard only and expose its result to a screen reader (see the accessibility rules in the `project-design` skill).

## Do not

- No re-marking or editing of an existing delivery from a marked cell: after an undo the cell behaves like any empty cell under T02's rules, and nothing else.
- No deletion of students or practices and no changes to their routes: that is T04 and T05.
- No third-party dependencies, frameworks or UI libraries; browser and Node built-ins only.
- No page reload to show the undone delivery, and no confirmation that relies on the browser's native `confirm()` dialog.

## Acceptance criteria

1. Server: `DELETE /api/deliveries/:studentId/:practiceId` answers `200` with the full updated data object and removes that delivery from the data file; an unknown `studentId` or `practiceId`, or a cell without a delivery, answers `404` with `{ "error": "…" }` and changes no file.
2. Logic: `webs/lliuraments.js` exports `undoDelivery(data, studentId, practiceId)` → a new data object with that delivery removed (the input object is not modified) and throws `Error("404")` when the student or the practice does not exist or the cell has no delivery. `cellStatus` and `renderCellText` from T01 keep working unchanged.
3. Page: a marked cell offers a button with the exact text `Esborra` that opens a confirmation dialog whose title is `Esborrar la entrega?` and whose buttons have the exact texts `Confirma` and `Cancel·la`. Confirming deletes the delivery and redraws the grid from the server response, so the cell shows `Pendent` again without reloading the page; `Cancel·la` closes the dialog and changes nothing. If the server answers an error or does not respond, the page shows the `error` message from the response, or `No s'ha pogut esborrar la entrega` when there is none, instead of going blank.
4. Tests: `npm test` passes and `tests/` contains unit tests for `undoDelivery` (delivery removed, `Error("404")` for an unknown student, practice or empty cell, input object not modified) and API tests that start `createServer` on port 0 against a temporary copy of the data file and check that `DELETE /api/deliveries/:studentId/:practiceId` answers `200` with the full updated object and persists the removal, and that an unknown pair or an empty cell answers `404` with `{ "error": "…" }` and writes nothing.

## Tests

- `tests/lliuraments.test.mjs`: `undoDelivery` — removes the delivery and the cell goes back to `"pending"`; throws `Error("404")` for an unknown `studentId`, an unknown `practiceId` or a cell without a delivery; never modifies its input.
- `tests/api.test.mjs`: `DELETE /api/deliveries/:studentId/:practiceId` — `200` with the full updated object and the removal persisted to the temporary data file; `404` with `{ "error": "…" }` for an unknown pair or an empty cell, with nothing written.
