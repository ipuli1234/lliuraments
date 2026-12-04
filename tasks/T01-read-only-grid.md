# T01 · Read-only grid

Depends on: —

## Goal

Start the Node server and show the teacher a read-only grid of students × practices on the single page: one row per student, one column per practice, and the delivery status in every cell. Nothing can be edited yet.

## Context

The server lives at the repository root as `server.js` and uses only Node built-in modules (`node:http`, `node:fs`, `node:path`…). It exports `createServer(dataFile)`, which returns a server that is not yet listening; it listens only when `server.js` is run directly, on the port from the `PORT` environment variable or `3000`, with `data/lliuraments.json` as the data file. The page lives entirely in `webs/` (`index.html`, `styles.css`, `main.js`, `lliuraments.js`) and gets its data with `fetch` from `GET /api/data` using `cache: "no-store"`; it never reads `data/lliuraments.json` directly and never ships its own copy of the data. The grid is the centrepiece of the page and follows the density and mobile rules of the `project-design` skill. Statuses are derived, never stored: `date > dueDate` → Tard, `date ≤ dueDate` → Lliurat, no delivery → Pendent.

## Do not

- No write API routes: marking and undoing a delivery belong to T02 and T03.
- No editing UI of any kind (date pickers, dialogs, buttons that change data): read-only display only.
- No third-party dependencies, frameworks or CDN assets; Node built-in modules and browser APIs only.
- No web files at the repository root; `data/lliuraments.json` keeps its seed data and is not rewritten by this task.

## Acceptance criteria

1. Server: `GET /api/data` answers `200` with the whole `{ "practices": [...], "students": [...], "deliveries": [...] }` object read from the data file on every request, and `server.js` exposes `createServer(dataFile)` without starting to listen on import. Any other `/api` route answers `404` with the JSON body `{ "error": "missatge" }` and changes no file.
2. Logic: `webs/lliuraments.js` exports `cellStatus(deliveries, studentId, practiceId)` → `"late" | "on-time" | "pending"` (a delivery whose `date` is after the practice `dueDate`, compared as UTC calendar days, is `"late"`; on or before the due date is `"on-time"`; no delivery is `"pending"`) and `renderCellText(status)` → `"Tard" | "Lliurat" | "Pendent"`.
3. Page: `webs/index.html` shows one `th` per practice and one row per student, and every cell shows the exact text `Lliurat`, `Tard` or `Pendent` (status text only, no raw dates, no editing controls). While data loads the page shows `Carregant…`; if the request fails or the server answers an error, it shows `No s'han pogut carregar les dades` instead of a blank page. All of this text is inserted with `textContent`, never `innerHTML`.
4. Tests: `npm test` passes and `tests/` contains unit tests for `cellStatus` (late, on-time, pending, and the boundary "delivered on the due date = on-time") and API tests that start `createServer` on port 0 against a temporary copy of the data file and check that `GET /api/data` returns the whole object and that an unknown `/api` route answers `404` with `{ "error": "…" }`.

## Tests

- `tests/lliuraments.test.mjs`: `cellStatus` — late, on-time, pending, delivered-on-the-due-date boundary; UTC day comparison (a date equal to the due date in UTC is on-time even if local time differs).
- `tests/api.test.mjs`: `GET /api/data` returns `200` with the full `{ practices, students, deliveries }` object; an unknown `/api` route returns `404` with `{ "error": "…" }`. Both start `createServer` on port 0 with a temporary copy of the data file, use `fetch`, and close the server afterwards; `data/lliuraments.json` is never touched.
