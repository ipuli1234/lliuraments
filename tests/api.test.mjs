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

test('no statistics route was added: the figures come from GET /api/data only', async () => {
  const before = await readFile(tempDataFile, 'utf8');

  for (const path of ['/api/stats', '/api/practices/1/stats', '/api/students/1/totals']) {
    const response = await fetch(`${baseUrl}${path}`, { cache: 'no-store' });
    assert.equal(response.status, 404, `${path} should not exist`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const body = await response.json();
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'an unknown route writes nothing');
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

// --- POST /api/students -----------------------------------------------------

function postStudent(body) {
  return fetch(`${baseUrl}/api/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
}

function putStudent(id, body) {
  return fetch(`${baseUrl}/api/students/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
}

function deleteStudent(id) {
  return fetch(`${baseUrl}/api/students/${id}`, { method: 'DELETE', cache: 'no-store' });
}

test('POST /api/students answers 200 with the full updated object and persists the new student', async () => {
  await resetDataFile();

  const response = await postStudent({ name: 'Nora Bosch', group: '1r BAT B' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.ok(Array.isArray(body.students));
  assert.ok(Array.isArray(body.deliveries));

  // The fixture's highest student id is 2, so the new student gets id 3.
  const added = body.students.find((student) => student.name === 'Nora Bosch');
  assert.deepEqual(added, { id: 3, name: 'Nora Bosch', group: '1r BAT B' });

  // The whole updated object is now on disk in the temporary data file.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
});

test('POST /api/students answers 400 for a missing or empty name and writes nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [{ group: '1r BAT A' }, { name: '', group: '1r BAT A' }, { name: '   ' }];
  for (const body of rejected) {
    const response = await postStudent(body);
    assert.equal(response.status, 400, `400 expected for ${JSON.stringify(body)}`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected add writes nothing');
});

// --- PUT /api/students/:id --------------------------------------------------

test('PUT /api/students/:id answers 200 with the full updated object and persists the rename', async () => {
  await resetDataFile();

  const response = await putStudent(2, { name: 'Marc Ferrer Roca', group: '1r BAT B' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.students));
  assert.deepEqual(
    body.students.find((student) => student.id === 2),
    { id: 2, name: 'Marc Ferrer Roca', group: '1r BAT B' },
  );

  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
});

test('PUT /api/students/:id answers 404 for an unknown id and 400 for a missing or empty name, writing nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [
    [99, { name: 'Algú' }, 404], // unknown id
    [1, { group: '1r BAT A' }, 400], // missing name
    [1, { name: '', group: '1r BAT A' }, 400], // empty name
    [1, { name: '   ' }, 400], // whitespace-only name
  ];
  for (const [id, body, status] of rejected) {
    const response = await putStudent(id, body);
    assert.equal(response.status, status, `HTTP ${status} expected for ${JSON.stringify(body)}`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected rename writes nothing');
});

// --- DELETE /api/students/:id ----------------------------------------------

test('DELETE /api/students/:id answers 200 with the full updated object and removes the student and their deliveries', async () => {
  await resetDataFile();

  // Student 2 has one delivery in the fixture; student 1 has another one.
  const response = await deleteStudent(2);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.students));
  assert.equal(body.students.some((student) => student.id === 2), false);
  assert.equal(
    body.deliveries.some((delivery) => delivery.studentId === 2),
    false,
    'the deleted student has no deliveries left in the response',
  );
  assert.ok(hasDelivery(body.deliveries, 1, 1, '2026-10-14'), 'the other delivery is untouched');

  // The cascade removal is persisted to the temporary data file.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
  assert.equal(persisted.students.some((student) => student.id === 2), false);
  assert.equal(persisted.deliveries.some((delivery) => delivery.studentId === 2), false);
});

test('DELETE /api/students/:id answers 404 for an unknown id and writes nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const response = await deleteStudent(99);
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.equal(typeof body.error, 'string');
  assert.ok(body.error.length > 0);

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected delete writes nothing');
});

// --- POST /api/practices ----------------------------------------------------

function postPractice(body) {
  return fetch(`${baseUrl}/api/practices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
}

function putPractice(id, body) {
  return fetch(`${baseUrl}/api/practices/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
}

function deletePractice(id) {
  return fetch(`${baseUrl}/api/practices/${id}`, { method: 'DELETE', cache: 'no-store' });
}

test('POST /api/practices answers 200 with the full updated object and persists the new practice', async () => {
  await resetDataFile();

  const response = await postPractice({ title: 'Moviment parabòlic', dueDate: '2026-12-12' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.ok(Array.isArray(body.students));
  assert.ok(Array.isArray(body.deliveries));

  // The fixture's highest practice id is 2, so the new practice gets id 3.
  assert.deepEqual(
    body.practices.find((practice) => practice.id === 3),
    { id: 3, title: 'Moviment parabòlic', dueDate: '2026-12-12' },
  );

  // The whole updated object is now on disk in the temporary data file.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
});

test('POST /api/practices answers 400 for a missing or empty title or a malformed date and writes nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [
    {}, // no body at all
    { dueDate: '2026-12-12' }, // missing title
    { title: '', dueDate: '2026-12-12' }, // empty title
    { title: '   ', dueDate: '2026-12-12' }, // whitespace-only title
    { title: 'Moviment parabòlic' }, // missing dueDate
    { title: 'Moviment parabòlic', dueDate: '2026-13-45' }, // impossible date
    { title: 'Moviment parabòlic', dueDate: '15/10/2026' }, // wrong date shape
  ];
  for (const body of rejected) {
    const response = await postPractice(body);
    assert.equal(response.status, 400, `400 expected for ${JSON.stringify(body)}`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected add writes nothing');
});

// --- PUT /api/practices/:id -------------------------------------------------

test('PUT /api/practices/:id answers 200 with the full updated object and persists the edit', async () => {
  await resetDataFile();

  const response = await putPractice(2, { title: 'Titració nova', dueDate: '2026-11-20' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.deepEqual(
    body.practices.find((practice) => practice.id === 2),
    { id: 2, title: 'Titració nova', dueDate: '2026-11-20' },
  );

  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
});

test('PUT /api/practices/:id answers 404 for an unknown id and 400 for a bad title or date, writing nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const rejected = [
    [99, { title: 'Titració nova', dueDate: '2026-11-20' }, 404], // unknown id
    [1, { dueDate: '2026-11-20' }, 400], // missing title
    [1, { title: '', dueDate: '2026-11-20' }, 400], // empty title
    [1, { title: '   ', dueDate: '2026-11-20' }, 400], // whitespace-only title
    [1, { title: 'Titració nova' }, 400], // missing dueDate
    [1, { title: 'Titració nova', dueDate: '2026-02-30' }, 400], // impossible date
    [1, { title: 'Titració nova', dueDate: '15/10/2026' }, 400], // wrong date shape
  ];
  for (const [id, body, status] of rejected) {
    const response = await putPractice(id, body);
    assert.equal(response.status, status, `HTTP ${status} expected for ${JSON.stringify(body)}`);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const error = await response.json();
    assert.equal(typeof error.error, 'string');
    assert.ok(error.error.length > 0);
  }

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected edit writes nothing');
});

// --- DELETE /api/practices/:id ----------------------------------------------

test('DELETE /api/practices/:id answers 200 with the full updated object and removes the practice and its deliveries', async () => {
  await resetDataFile();

  // Give practice 2 a delivery first, so a practice with deliveries is deleted
  // while another delivery (of practice 2) must survive.
  const marking = await postDelivery({ studentId: 1, practiceId: 2, date: '2026-11-09' });
  assert.equal(marking.status, 200);

  // Practice 1 has both deliveries of the fixture.
  const response = await deletePractice(1);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);

  const body = await response.json();
  assert.ok(Array.isArray(body.practices));
  assert.equal(body.practices.some((practice) => practice.id === 1), false);
  assert.equal(
    body.deliveries.some((delivery) => delivery.practiceId === 1),
    false,
    'the deleted practice has no deliveries left in the response',
  );
  assert.ok(hasDelivery(body.deliveries, 1, 2, '2026-11-09'), 'the other delivery is untouched');

  // The cascade removal is persisted to the temporary data file.
  const persisted = JSON.parse(await readFile(tempDataFile, 'utf8'));
  assert.deepEqual(persisted, body);
  assert.equal(persisted.practices.some((practice) => practice.id === 1), false);
  assert.equal(persisted.deliveries.some((delivery) => delivery.practiceId === 1), false);
});

test('DELETE /api/practices/:id answers 404 for an unknown id and writes nothing', async () => {
  await resetDataFile();
  const before = await readFile(tempDataFile, 'utf8');

  const response = await deletePractice(99);
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.equal(typeof body.error, 'string');
  assert.ok(body.error.length > 0);

  assert.equal(await readFile(tempDataFile, 'utf8'), before, 'a rejected delete writes nothing');
});
