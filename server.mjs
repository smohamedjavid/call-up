// Local dev server: serves public/ and mounts every api/*.js handler. Node built-ins only.
//   npm run dev   then open http://localhost:8803
import http from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 8803;

// optional .env with COINGECKO_API_KEY=... (never committed)
const envFile = path.join(ROOT, '.env');
if (!process.env.COINGECKO_API_KEY && existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?COINGECKO_API_KEY\s*=\s*(.+?)\s*$/.exec(line);
    if (m) process.env.COINGECKO_API_KEY = m[1].replace(/^["']|["']$/g, '');
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.ico': 'image/x-icon',
};

// Same headers as vercel.json, so the local server behaves like the deployed site.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const handlers = new Map();
for (const f of await readdir(path.join(ROOT, 'api'))) {
  if (!f.endsWith('.js')) continue;
  const mod = await import(pathToFileURL(path.join(ROOT, 'api', f)).href);
  handlers.set(`/api/${f.slice(0, -3)}`, mod.default);
}

function shim(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); };
  return res;
}

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
    const handler = handlers.get(url.pathname.replace(/\/$/, ''));
    if (handler) {
      req.query = Object.fromEntries(url.searchParams);
      return await handler(req, shim(res));
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    else if (rel === '/methods') rel = '/methods.html';
    const file = path.normalize(path.join(PUBLIC, rel));
    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.statusCode = 403; return res.end('Forbidden'); }
    const s = await stat(file).catch(() => null);
    if (!s || !s.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Not found');
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(await readFile(file));
  } catch (e) {
    console.error(`request failed: ${req.method} ${url ? url.pathname : '?'}: ${e.message}`);
    if (!res.headersSent) { res.statusCode = 500; res.setHeader('Content-Type', 'application/json'); }
    res.end(JSON.stringify({ error: 'server_error', message: 'Something went wrong on the server.' }));
  }
});

server.listen(PORT, () => {
  console.log(`Call-Up on http://localhost:${PORT}`);
  console.log(process.env.COINGECKO_API_KEY ? 'Live look-ups on (key found in the environment).' : 'No COINGECKO_API_KEY: the study data works, live look-ups return a plain error.');
});
