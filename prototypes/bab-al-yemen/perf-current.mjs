// Render time of the CURRENT custom engine on this machine's GPU, measured like perf.mjs (each frame waits for the GPU).
//   node scripts/build.mjs && node prototypes/bab-al-yemen/perf-current.mjs
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
const server = await startServer('dist', 4182);
// --dgpu asks Chromium for the discrete graphics card on dual-GPU laptops (default: whichever the OS hands out)
const DGPU = process.argv.includes('--dgpu') ? ['--force_high_performance_gpu'] : [];
const browser = await chromium.launch({ args: [...DGPU, '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] });
for (const [w, h] of [[1600, 900], [810, 1440]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto('http://127.0.0.1:4182/');
  await page.waitForFunction(() => window.__articode && window.__articode.time > 1, null, { timeout: 60000 });
  const r = await page.evaluate(() => new Promise((resolve) => {
    const e = window.__articode, r = e.renderer, gl = r.gl, orig = r.render.bind(r), px = new Uint8Array(4);
    let acc = 0, n = 0;
    r.render = (...a) => { const t = performance.now(); orig(...a); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); acc += performance.now() - t; n++; };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    setTimeout(() => resolve({ ms: acc / n, n, canvas: `${r.width}x${r.height}`, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?' }), 6000);
  }));
  console.log(`current engine  viewport ${w}x${h}  canvas ${r.canvas}  ${r.ms.toFixed(1)} ms/frame = ${(1000 / r.ms).toFixed(0)} fps render-limited  (${r.n} frames)  ${r.gpu}`);
  await page.close();
}
await browser.close();
server.close();
