// HTTP server for the "Lliuraments" app. Node built-in modules only.
// Serves the static files from webs/ and a JSON API under /api: a read-only
// GET /api/data, a POST /api/deliveries that persists a delivery and a
// DELETE /api/deliveries/:studentId/:practiceId that removes one, the student
// routes (POST /api/students, PUT and DELETE /api/students/:id), and the
// practice routes (POST /api/practices, PUT and DELETE /api/practices/:id).

import { createServer as createHttpServer } from 'node:http';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  addPractice,
  addStudent,
  cellStatus,
  deletePractice,
  deleteStudent,
  markDelivery,
  renamePractice,
  renameStudent,
  renderCellText,
  undoDelivery,
} from './webs/lliuraments.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(HERE, 'webs');
const DEFAULT_DATA_FILE = join(HERE, 'data', 'lliuraments.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

// Collect the whole request body as a string (empty when there is none).
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_048_576) {
        reject(new Error('payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

// Rewrite the whole data file atomically: write a uniquely named temp file in
// the SAME directory as the data file (so the rename stays on one volume and
// cannot fail with EXDEV), then rename it over the target. A concurrent
// GET /api/data therefore sees either the old or the new file, never a partial
// one. The temp file is removed if the rename fails partway through.
async function writeDataFile(dataFile, data) {
  const dir = dirname(dataFile);
  const tempFile = join(dir, `.lliuraments.${process.pid}.${Date.now()}.tmp`);
  try {
    await writeFile(tempFile, JSON.stringify(data, null, 2), 'utf8');
    await rename(tempFile, dataFile);
  } catch (error) {
    await rm(tempFile, { force: true }).catch(() => {});
    throw error;
  }
}

// Serve a static file from webs/. Returns once the response is finished.
async function serveStatic(pathname, res) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const safeRel = normalize(decodeURIComponent(rel)).replace(/^([/\\])+/, '');
  const filePath = join(WEB_DIR, safeRel);
  // Block path traversal that escapes the webs/ directory.
  if (filePath !== WEB_DIR && !filePath.startsWith(WEB_DIR + sep)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  let contents;
  try {
    contents = await readFile(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const type = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  res.end(contents);
}

// Build a request handler. The data file is re-read on every /api/data request.
export function createRequestHandler(dataFile = DEFAULT_DATA_FILE) {
  return async function handle(req, res) {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    if (pathname === '/api/data' && req.method === 'GET') {
      let raw;
      try {
        raw = await readFile(dataFile, 'utf8');
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }
      sendJson(res, 200, data);
      return;
    }

    // Mark a delivery: persist it and answer with the full updated data object.
    if (pathname === '/api/deliveries' && req.method === 'POST') {
      let body;
      try {
        const raw = await readBody(req);
        body = raw ? JSON.parse(raw) : null;
      } catch {
        sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
        return;
      }

      // A malformed body — a missing studentId or practiceId, or a missing or
      // malformed date — is a 400 and never touches the data file.
      const { studentId, practiceId, date } = body && typeof body === 'object' ? body : {};
      if (
        !body ||
        typeof body !== 'object' ||
        studentId === undefined ||
        studentId === null ||
        practiceId === undefined ||
        practiceId === null ||
        typeof date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)
      ) {
        sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
        return;
      }

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("404"/"409"/"400") for the
      // cases the API must reject, and returns a NEW object when it is valid.
      let updated;
      try {
        updated = markDelivery(data, studentId, practiceId, date);
      } catch (error) {
        const status = Number(error.message);
        const code = status === 404 || status === 409 || status === 400 ? status : 400;
        const message =
          code === 404
            ? 'Alumne o pràctica desconeguts'
            : code === 409
              ? 'Aquesta cel·la ja té una entrega'
              : 'Data no vàlida';
        sendJson(res, code, { error: message });
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'ha pogut desar la entrega' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Undo a delivery: remove it, persist the result and answer with the full
    // updated data object. The ids are the numeric ids used in the data file.
    const undoMatch = /^\/api\/deliveries\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (undoMatch && req.method === 'DELETE') {
      const studentId = Number(undoMatch[1]);
      const practiceId = Number(undoMatch[2]);

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("404") when the student, the
      // practice or the delivery does not exist, and a 404 never writes.
      let updated;
      try {
        updated = undoDelivery(data, studentId, practiceId);
      } catch (error) {
        if (error.message === '404') {
          sendJson(res, 404, { error: 'Alumne, pràctica o entrega desconeguts' });
        } else {
          sendJson(res, 500, { error: 'No s\'ha pogut esborrar l\'entrega' });
        }
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'ha pogut esborrar l\'entrega' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Create a student: persist it and answer with the full updated data object.
    if (pathname === '/api/students' && req.method === 'POST') {
      let body;
      try {
        const raw = await readBody(req);
        body = raw ? JSON.parse(raw) : null;
      } catch {
        sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
        return;
      }

      const { name, group } = body && typeof body === 'object' ? body : {};

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("400") for a missing or empty
      // name, and a 400 never writes the data file.
      let updated;
      try {
        updated = addStudent(data, name, group);
      } catch (error) {
        if (error.message === '400') {
          sendJson(res, 400, { error: 'El nom de l\'alumne és obligatori' });
        } else {
          sendJson(res, 500, { error: 'No s\'ha pogut desar l\'alumne' });
        }
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'ha pogut desar l\'alumne' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Rename a student (and change the group when the body carries one): the
    // answer is the full updated data object. The id is the numeric student id.
    const studentMatch = /^\/api\/students\/([^/]+)$/.exec(pathname);
    if (studentMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
      const id = Number(studentMatch[1]);

      let body = null;
      if (req.method === 'PUT') {
        try {
          const raw = await readBody(req);
          body = raw ? JSON.parse(raw) : null;
        } catch {
          sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
          return;
        }
      }

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("400") for a missing or empty
      // name and Error("404") for an unknown id; neither case writes the file.
      let updated;
      try {
        if (req.method === 'PUT') {
          const { name, group } = body && typeof body === 'object' ? body : {};
          updated = renameStudent(data, id, name, group);
        } else {
          updated = deleteStudent(data, id);
        }
      } catch (error) {
        if (error.message === '404') {
          sendJson(res, 404, { error: 'Alumne desconegut' });
        } else if (error.message === '400') {
          sendJson(res, 400, { error: 'El nom de l\'alumne és obligatori' });
        } else {
          sendJson(res, 500, { error: 'No s\'han pogut desar els canvis' });
        }
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut desar els canvis' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Create a practice: persist it and answer with the full updated data object.
    if (pathname === '/api/practices' && req.method === 'POST') {
      let body;
      try {
        const raw = await readBody(req);
        body = raw ? JSON.parse(raw) : null;
      } catch {
        sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
        return;
      }

      const { title, dueDate } = body && typeof body === 'object' ? body : {};

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("400") for a missing or empty
      // title or a malformed date, and a 400 never writes the data file.
      let updated;
      try {
        updated = addPractice(data, title, dueDate);
      } catch (error) {
        if (error.message === '400') {
          sendJson(res, 400, { error: 'Cal un títol i una data límit vàlids' });
        } else {
          sendJson(res, 500, { error: 'No s\'ha pogut desar la pràctica' });
        }
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'ha pogut desar la pràctica' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Edit or delete a practice: the answer is the full updated data object.
    // Deleting a practice also removes its deliveries (cascade). The id is the
    // numeric practice id.
    const practiceMatch = /^\/api\/practices\/([^/]+)$/.exec(pathname);
    if (practiceMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
      const id = Number(practiceMatch[1]);

      let body = null;
      if (req.method === 'PUT') {
        try {
          const raw = await readBody(req);
          body = raw ? JSON.parse(raw) : null;
        } catch {
          sendJson(res, 400, { error: 'Sol·licitud no vàlida' });
          return;
        }
      }

      let data;
      try {
        data = JSON.parse(await readFile(dataFile, 'utf8'));
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut carregar les dades' });
        return;
      }

      // Reuse the shared logic: it throws Error("400") for a missing or empty
      // title or a malformed date, and Error("404") for an unknown id; neither
      // case writes the file.
      let updated;
      try {
        if (req.method === 'PUT') {
          const { title, dueDate } = body && typeof body === 'object' ? body : {};
          updated = renamePractice(data, id, title, dueDate);
        } else {
          updated = deletePractice(data, id);
        }
      } catch (error) {
        if (error.message === '404') {
          sendJson(res, 404, { error: 'Pràctica desconeguda' });
        } else if (error.message === '400') {
          sendJson(res, 400, { error: 'Cal un títol i una data límit vàlids' });
        } else {
          sendJson(res, 500, { error: 'No s\'han pogut desar els canvis' });
        }
        return;
      }

      try {
        await writeDataFile(dataFile, updated);
      } catch {
        sendJson(res, 500, { error: 'No s\'han pogut desar els canvis' });
        return;
      }

      sendJson(res, 200, updated);
      return;
    }

    // Any other /api route (including the bare /api prefix) is unknown: answer
    // 404 with a JSON error body, and never touch a file while doing it.
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Ruta desconeguda' });
      return;
    }

    await serveStatic(pathname, res);
  };
}

// Return an HTTP server that is NOT yet listening.
export function createServer(dataFile = DEFAULT_DATA_FILE) {
  return createHttpServer(createRequestHandler(dataFile));
}

// Only start listening when this file is run directly (e.g. `node server.js`).
const entry = process.argv[1] ? fileURLToPath(import.meta.url) : null;
if (entry && process.argv[1] === entry) {
  const port = Number(process.env.PORT) || 3000;
  createServer(DEFAULT_DATA_FILE).listen(port, () => {
    console.log(`Lliuraments server listening on http://localhost:${port}`);
  });
}
