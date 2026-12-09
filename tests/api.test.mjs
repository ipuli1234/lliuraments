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

  // POST /api/deliveries is now a real write route (checked in its own tests
  // below), so only genuinely unknown method + path pairs are listed here.
  for (const [method, path] of [['GET', '/api'], ['POST', '/api/data'], ['GET', '/api/deliveries']]) {
    const response = await fetch(`${baseUrl}${path}`, { method, cache: 'no-store' });
    assert.equal(response.status, 404, `${method} ${path} should be 404`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const body = await response.json();
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length > 0);
  }

  // There are no write routes for these paths: the data file is byte-for-byte
  // unchanged.
  const after = await readFile(tempDataFile, 'utf8');
  assert.equal(after, before);
});

// --- POST /api/deliveries ---------------------------------------------------

function postDelivery(body) {
  return fetch(`${baseUrl}/api/deliveries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
}

function hasDelivery(deliveries, studentId, practiceId, date) {
  return (
    Array.isArray(deliveries) &&
    deliveries.some(
      (delivery) =>
        delivery.studentId === studentId &&
        delivery.practiceId === practiceId &&
        delivery.date === date,
    )
  );
}

test('POST /api/deliveries answers 200 with the full updated object and persists it', async () => {
  // (2, 2) is empty in the fixture, so this is a fresh marking.
  const response = await postDelivery({ studentId: 2, practiceId: 2, date: '2026-11-20' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.ok(Array.isArray(body.students));
  assert.ok(hasDelivery(body.deliveries, 2, 2, '2026-11-20'), 'the response carries the new delivery');

  // The same delivery is now on disk in the temporary data file.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.ok(
    hasDelivery(persisted.deliveries, 2, 2, '2026-11-20'),
    'the delivery was persisted to the file',
  );
});

test('POST /api/deliveries answers 400 for a malformed body and writes nothing', async () => {
  const before = await readFile(tempDataFile, 'utf8');

  const malformed = [
    { studentId: 1, practiceId: 1 }, // missing date
    { studentId: 1, practiceId: 1, date: '2026-13-45' }, // invalid date
    { practiceId: 1, date: '2026-11-20' }, // missing studentId
    { studentId: 1, date: '2026-11-20' }, // missing practiceId
  ];
  for (const body of malformed) {
    const response = await postDelivery(body);
    assert.equal(response.status, 400, `400 expected for ${JSON.stringify(body)}`);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a malformed body writes nothing');
});

test('POST /api/deliveries answers 404 for an unknown id and 409 for a marked cell, writing nothing', async () => {
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [
    [{ studentId: 99, practiceId: 1, date: '2026-11-20' }, 404], // unknown student
    [{ studentId: 1, practiceId: 99, date: '2026-11-20' }, 404], // unknown practice
    [{ studentId: 1, practiceId: 1, date: '2026-10-14' }, 409], // already marked
  ];
  for (const [body, status] of rejected) {
    const response = await postDelivery(body);
    assert.equal(response.status, status, `HTTP ${status} expected for ${JSON.stringify(body)}`);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected request writes nothing');
});

// --- DELETE /api/deliveries/:studentId/:practiceId -------------------------

// Restore the known fixture first: these tests must not depend on the deliveries
// earlier tests added to the temporary file.
async function resetDataFile() {
  await writeFile(tempDataFile, JSON.stringify(FIXTURE), 'utf8');
}

function deleteDelivery(studentId, practiceId) {
  return fetch(`${baseUrl}/api/deliveries/${studentId}/${practiceId}`, {
    method: 'DELETE',
    cache: 'no-store',
  });
}

test('DELETE /api/deliveries/:studentId/:practiceId answers 200 with the full updated object and persists the removal', async () => {
  await resetDataFile();

  // (1, 1) is marked in the fixture, (2, 1) as well.
  const response = await deleteDelivery(1, 1);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.ok(Array.isArray(body.students));
  assert.ok(Array.isArray(body.deliveries));
  assert.equal(
    hasDelivery(body.deliveries, 1, 1, '2026-10-14'),
    false,
    'the undone delivery is gone from the response',
  );

  // The removal is persisted to the temporary data file, which now matches the
  // response object exactly.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
  assert.equal(hasDelivery(persisted.deliveries, 1, 1, '2026-10-14'), false);
  // The other delivery is untouched.
  assert.ok(hasDelivery(body.deliveries, 2, 1, '2026-10-21'));
  assert.equal(body.deliveries.length, 1);
});

test('DELETE /api/deliveries/:studentId/:practiceId answers 404 for an unknown pair or an empty cell and writes nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [
    [99, 1], // unknown student
    [1, 99], // unknown practice
    [1, 2], // known pair, but the cell has no delivery
  ];
  for (const [studentId, practiceId] of rejected) {
    const response = await deleteDelivery(studentId, practiceId);
    assert.equal(response.status, 404, `404 expected for (${studentId}, ${practiceId})`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const body = await response.json();
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length > 0);
  }

  assert.equal(
    await readFile(tempDataFile, 'utf8'),
    before,
    'a rejected undo writes nothing',
  );
});
