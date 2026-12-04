---
name: code-review
description: How to review code changes in this app (plain HTML/CSS/JavaScript plus a dependency-free Node server). Use when verifying a task's implementation, checking acceptance criteria, or looking for regressions before a task is marked done.
---

# Code review

Review the files changed by the current task. Work through the checks below **in this exact order** and give a verdict for each one. Prefer small, targeted fixes over large refactors: when something is merely untidy but works and meets the criteria, say so and move on instead of demanding a rewrite.

## 1. Acceptance criteria

- Re-read the task file in `tasks/` and check every acceptance criterion against the actual code, one by one (the four criteria cover the API, the pure logic, the page and the tests).
- Then check the task's `## Tests` section: the unit tests and API tests it lists must exist and pass.
- A criterion only passes when you can point at the code (or a test result) that proves it.

## 2. Existing functionality

- Confirm the change does not break anything that already worked. Run `npm test` — all tests, not only the new ones — and read the surrounding code for regressions the diff could have introduced.

## 3. Data flows through the API only

- The page must fetch and save data **only** through the server's API: `GET /api/data` with `fetch` and `cache: "no-store"` for reads, API calls for every change.
- No data may be hard-coded in the client: no sample lists, seed arrays or literal records written into the JavaScript or the HTML. The page must not read `data/lliuraments.json` directly. If the page ships with its own copy of the data, it fails.

## 4. Server behaviour

- The server validates everything it receives: unknown ids or paths, empty values, wrong types and out-of-range values must be rejected, not trusted.
- Status codes: every successful write answers `200` with the full updated data; invalid data or malformed JSON answers `400`; an unknown route or id answers `404`. Error bodies always look like `{ "error": "missatge" }` and a failed request changes nothing.
- Request bodies larger than 100 kB are rejected, and no file outside `webs/` is ever served (check for path traversal or unguarded static-file handling).
- The data file is read on every request and written on every change (temp file first, then rename), with no in-memory copy kept between requests.

## 5. Safe DOM insertion

- Any text that comes from data (server responses, user input) must be inserted with `textContent` (or `createTextNode`). `innerHTML` with interpolated data is a fail, whatever the source looks like.

## 6. Design compliance

- Check the page against the `project-design` skill: structure, styles, tables, states, density, controls, accessibility and the mobile layout.

## 7. Simplicity and legibility

- The code should be simple and readable: no dead code, no commented-out blocks, no leftover `console.log`.

## Tests

- Run `npm test` before writing the report and paste its full output into the report.
- The task passes only if the whole suite passes. Never run `npm start`: it never exits.

## Reporting

- Report pass or fail per check, with file and line references for every failure and a concrete, minimal fix suggestion.
- End with a single verdict: the task can be marked done, or it cannot and here is exactly what must change first.
