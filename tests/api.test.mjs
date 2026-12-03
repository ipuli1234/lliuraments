import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { createServer } from '../server.js';

// Self-contained fixture: the tests never read from or write to the real
// data/lliuraments.json — they run against a temporary copy created below.
const FIXTURE = {
  practices: [
    { id: 1, title: 'Xifres significatives', dueDate: '2026-10-15' },
    { id: 2, title: 'Titració àcid-base', dueDate: '2026-11-10' },
  ],
  students: [
    { id: 1, name: 'Anna Puig', group: '1r BAT A' },
    { id: 2, name: 'Marc Ferrer', group: '1r BAT A' },
  ],
  deliveries: [
    { studentId: 1, practiceId: 1, date: '2026-10-14' },
    { studentId: 2, practiceId: 1, date: '2026-10-21' },
  ],
};

let server;
let baseUrl;
let tempDir;
let tempDataFile;

before(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'lliuraments-api-'));
  tempDataFile = join(tempDir, 'lliuraments.json');
  await writeFile(tempDataFile, JSON.stringify(FIXTURE), 'utf8');
  server = createServer(tempDataFile);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

test('GET /api/data returns 200 with the full data object', async () => {
  const response = await fetch(`${baseUrl}/api/data`, { cache: 'no-store' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.deepEqual(body, FIXTURE);
  assert.ok(Array.isArray(body.practices));
  assert.ok(Array.isArray(body.students));
  assert.ok(Array.isArray(body.deliveries));
});

test('GET /api/data re-reads the data file on every request (no caching)', async () => {
  const first = await (await fetch(`${baseUrl}/api/data`, { cache: 'no-store' })).json();
  assert.equal(first.deliveries.length, 2);

  // Change the temporary file behind the server and request again.
  const changed = structuredClone(FIXTURE);
  changed.deliveries.push({ studentId: 1, practiceId: 2, date: '2026-11-20' });
  await writeFile(tempDataFile, JSON.stringify(changed), 'utf8');

  const second = await (await fetch(`${baseUrl}/api/data`, { cache: 'no-store' })).json();
  assert.equal(second.deliveries.length, 3);
});

test('createServer returns a server that is not listening yet', () => {
  const idle = createServer(tempDataFile);
  assert.equal(idle.listening, false);
});

test('an unknown /api route answers 404 with a JSON error body', async () => {
  const response = await fetch(`${baseUrl}/api/no-existeix`, { cache: 'no-store' });
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.equal(typeof body.error, 'string');
  assert.ok(body.error.length > 0);
});

test('the bare /api prefix and non-GET /api methods also answer 404 and change no file', async () => {
  const before = await readFile(tempDataFile, 'utf8');

  for (const [method, path] of [['GET', '/api'], ['POST', '/api/data'], ['POST', '/api/deliveries']]) {
    const response = await fetch(`${baseUrl}${path}`, { method, cache: 'no-store' });
    assert.equal(response.status, 404, `${method} ${path} should be 404`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const body = await response.json();
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length > 0);
  }

  // There are no write routes: the data file is byte-for-byte unchanged.
  const after = await readFile(tempDataFile, 'utf8');
  assert.equal(after, before);
});
