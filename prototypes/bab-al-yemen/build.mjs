// Builds the concept prototype into prototypes/bab-al-yemen/dist (git-ignored).
//   node prototypes/bab-al-yemen/build.mjs            build
//   node prototypes/bab-al-yemen/build.mjs --serve    build, then serve on http://localhost:4180
//   node prototypes/bab-al-yemen/build.mjs --shots    build, then save concept frames to docs/concepts/
import esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dist = path.join(here, 'dist');
const PORT = 4180;

fs.mkdirSync(dist, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(here, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  outfile: path.join(dist, 'proto.js'),
  logLevel: 'warning',
});
fs.copyFileSync(path.join(here, 'index.html'), path.join(dist, 'index.html'));
const js = fs.readFileSync(path.join(dist, 'proto.js'));
console.log(`proto.js  ${(js.length / 1024).toFixed(0)} KB  (gzip ${(zlib.gzipSync(js).length / 1024).toFixed(0)} KB)`);

function serve() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent((req.url || '/').split('?')[0]);
    const file = path.join(dist, name === '/' ? 'index.html' : name);
    if (!file.startsWith(dist) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

if (process.argv.includes('--serve')) {
  await serve();
  console.log(`http://localhost:${PORT}/  (?concept=golden|diorama|night  &shot=gate|souq|hq|city|diorama|office  &q=low  &ui=0)`);
}

if (process.argv.includes('--shots')) {
  const { chromium } = await import('playwright');
  const out = path.join(root, 'docs/concepts');
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  // Default: software GL, reproducible on any machine. `--gpu` asks for the real graphics card instead.
  const gpu = process.argv.includes('--gpu');
  const browser = await chromium.launch({ args: gpu ? [...(process.argv.includes('--dgpu') ? ['--force_high_performance_gpu'] : []), '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const frames = [
    ['1-golden-gate', 'golden', 'gate', 1600, 900],
    ['1-golden-souq', 'golden', 'souq', 1600, 900],
    ['1-golden-hq', 'golden', 'hq', 1600, 900],
    ['2-diorama-district', 'diorama', 'diorama', 1600, 900],
    ['2-diorama-office', 'diorama', 'office', 1600, 900],
    ['2-diorama-city', 'diorama', 'city', 1600, 900],
    ['3-night-souq', 'night', 'souq', 1600, 900],
    ['3-night-gate', 'night', 'gate', 1600, 900],
    ['3-night-office', 'night', 'office', 1600, 900],
    ['portrait-golden-gate', 'golden', 'gate', 810, 1440],
    ['portrait-night-office', 'night', 'office', 810, 1440],
  ].filter((f) => !only || only.some((o) => f[0].includes(o)));
  const errors = [];
  for (const [name, concept, shot, w, h] of frames) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
    await page.goto(`http://127.0.0.1:${PORT}/?concept=${concept}&shot=${shot}&ui=0&freeze=8`);
    await page.waitForFunction(() => window.__proto?.ready && window.__proto.frames() >= 8, null, { timeout: 300000 });
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 90, timeout: 120000 });
    if (name === frames[0][0]) console.log('renderer:', await page.evaluate(() => window.__proto.gpu));
    const s = await page.evaluate(() => window.__proto.stats);
    console.log(`${name}.jpg  ${s ? `${s.calls} draw calls, ${(s.triangles / 1e6).toFixed(2)}M triangles` : ''}`);
    await page.close();
  }
  await browser.close();
  server.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
}
