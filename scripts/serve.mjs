// Minimal static file server for the production build (used by `npm run preview` and the tests).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './shared.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

export function startServer(dir, port) {
  const base = path.resolve(root, dir);
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = path.join(base, url);
    if (!file.startsWith(base)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) file = path.join(base, 'index.html');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(root, 'scripts/serve.mjs')) {
  const dir = process.argv[2] || 'dist';
  const port = Number(process.argv[3] || 4173);
  await startServer(dir, port);
  console.log(`  Serving ${dir}/ → http://localhost:${port}/`);
}
