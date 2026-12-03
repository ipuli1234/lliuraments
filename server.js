// HTTP server for the "Lliuraments" app. Node built-in modules only.
// Serves the static files from webs/ and a read-only JSON API under /api.

import { createServer as createHttpServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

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
