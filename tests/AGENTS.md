# tests/AGENTS.md — test rules

Rules for the test suite of this repository. The `## Tests` section of each task file in `tasks/` lists the tests that task must add; this file only documents the rules that apply to every test.

## Layout

- `tests/lliuraments.test.mjs` — unit tests for the pure logic exported by `webs/lliuraments.js`.
- `tests/api.test.mjs` — HTTP tests against the API.
- Both run with `node --test` (via `npm test`) and import only `node:test`, `node:assert` and project modules. No third-party test framework.

## API tests

- Start the server with `createServer(dataFile)` from `server.js`, listening on port 0 (an ephemeral port), never a fixed port.
- Run each test against a **temporary copy** of the data file, created in the test and deleted afterwards. No test may read from or write to the real `data/lliuraments.json`.
- Make requests with `fetch` and assert the status code, the JSON body and, for successful writes, that the change was persisted to the temporary file.
- Close the server when the test ends, so the suite exits.

## General

- Tests are deterministic: no reliance on the machine's local time zone (dates are compared as UTC calendar days), no network beyond `127.0.0.1` to the test server, no shared state between tests.
- `npm test` must pass from a clean checkout with no dependencies installed.
