// Measures the GPU render time per frame of the concept prototype on this machine (run build.mjs first).
// A headless browser paces frames itself (about 22 fps here even for an empty scene), so frames-per-second read
// from it is meaningless; instead each frame waits for the GPU and we report milliseconds per frame.
//   node prototypes/bab-al-yemen/perf.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = 4181;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(dist, name === '/' ? 'index.html' : name);
  if (!file.startsWith(dist) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// --dgpu asks Chromium for the discrete graphics card on dual-GPU laptops (default: whichever the OS hands out)
const DGPU = process.argv.includes('--dgpu') ? ['--force_high_performance_gpu'] : [];
const browser = await chromium.launch({ args: [...DGPU, '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
// [concept, shot, quality, width, height, extra query]
const runs = process.argv.includes('--stages')
  ? [
      ['golden', 'gate', 'low', 1600, 900, ''],
      ['golden', 'gate', 'low', 1600, 900, '&ao=0'],
      ['golden', 'gate', 'low', 1600, 900, '&ao=0&bloom=0'],
      ['golden', 'gate', 'low', 1600, 900, '&post=0'],
      ['golden', 'gate', 'low', 1600, 900, '&post=0&shadow=0'],
      ['golden', 'gate', 'low', 1600, 900, '&ao=0&bloom=0&px=0.75'],
      ['golden', 'gate', 'low', 1600, 900, '&ao=0&bloom=0&shadow=0&px=0.75'],
      ['diorama', 'office', 'low', 1600, 900, '&post=0&shadow=0'],
      ['golden', 'gate', 'low', 1600, 900, '&post=0&shadow=0&city=0'],
      ['golden', 'gate', 'low', 640, 360, '&post=0&shadow=0&city=0'],
    ]
  : [
      ['golden', 'gate', 'high', 1600, 900, ''],
      ['golden', 'gate', 'low', 1600, 900, ''],
      ['golden', 'gate', 'low', 1600, 900, '&ao=0'],
      ['golden', 'gate', 'low', 1280, 720, '&ao=0'],
      ['golden', 'souq', 'low', 1600, 900, ''],
      ['diorama', 'office', 'high', 1600, 900, ''],
      ['diorama', 'office', 'low', 1600, 900, ''],
      ['night', 'souq', 'high', 1600, 900, ''],
      ['night', 'souq', 'low', 1600, 900, ''],
      ['golden', 'gate', 'low', 810, 1440, ''],
    ];
let gpu = '';
for (const [concept, shot, q, w, h, extra] of runs) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/?concept=${concept}&shot=${shot}&q=${q}&ui=0&bench=1${extra}`);
  await page.waitForFunction(() => window.__proto?.ready && window.__proto.frames() > 10, null, { timeout: 120000 });
  gpu ||= await page.evaluate(() => window.__proto.gpu);
  const r = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const f0 = window.__proto.frames(), t0 = performance.now();
        setTimeout(() => resolve({ paced: ((window.__proto.frames() - f0) * 1000) / (performance.now() - t0), ...window.__proto.stats }), 7000);
      }),
  );
  console.log(`${concept}/${shot}  ${q.padEnd(4)}  ${w}x${h}  ${(extra || '-').padEnd(24)} ${r.ms.toFixed(1)} ms/frame = ${(1000 / r.ms).toFixed(0)} fps render-limited   ${r.calls} calls  ${(r.triangles / 1e6).toFixed(2)}M tris`);
  await page.close();
}
console.log('GPU:', gpu);
await browser.close();
server.close();
