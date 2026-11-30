// Render time per frame of the app on this machine's graphics card.
// A headless browser paces frames itself, so its frames-per-second mean little; instead every frame waits for the
// card (one pixel is read back) and the time is reported in milliseconds.
//   npm run perf            the discrete card on dual-GPU laptops
//   node scripts/perf.mjs   whichever card the OS hands out
//   options: --dgpu  --only=sanaa|classic  --size=1920x1080
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DGPU = process.argv.includes('--dgpu') ? ['--force_high_performance_gpu'] : [];
const only = arg('only');
const [W, H] = (arg('size') ?? '1600x900').split('x').map(Number);

// [engine, quality, view, width, height]
const runs = [
  ['sanaa', 'high', 'office', W, H],
  ['sanaa', 'high', 'district', W, H],
  ['sanaa', 'balanced', 'office', W, H],
  ['sanaa', 'balanced', 'district', W, H],
  ['sanaa', 'balanced', 'office', 810, 1440],
  ['classic', 'high', 'office', W, H],
  ['classic', 'balanced', 'office', W, H],
].filter((r) => !only || r[0] === only);

const server = await startServer('dist', 4182);
const browser = await chromium.launch({ args: [...DGPU, '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
let gpu = '';
for (const [engine, quality, view, w, h] of runs) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  // adapt=0: keep the requested quality even if this card is slow, that is what is being measured
  await page.goto(`http://127.0.0.1:4182/?engine=${engine}&adapt=0`);
  await page.waitForFunction(() => window.__articode && window.__articode.time > 0.5, null, { timeout: 120000 });
  await page.evaluate(([quality, view]) => {
    window.__articodeStore.ui({ quality });
    const e = window.__articode;
    e.applyView(view, true);
  }, [quality, view]);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => new Promise((resolve) => {
    const e = window.__articode, r = e.renderer, gl = r.gl, orig = r.render.bind(r), px = new Uint8Array(4);
    let acc = 0, n = 0;
    r.render = (...a) => {
      const t = performance.now();
      orig(...a);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      acc += performance.now() - t;
      n++;
    };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    setTimeout(() => resolve({ ms: acc / n, n, canvas: `${r.width}x${r.height}`, stats: r.stats, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?' }), 6000);
  }));
  gpu ||= r.gpu;
  const extra = r.stats ? `  ${r.stats.calls} calls  ${(r.stats.triangles / 1e6).toFixed(2)}M tris` : '';
  console.log(`${engine.padEnd(7)} ${quality.padEnd(8)} ${view.padEnd(8)} ${w}x${h}  canvas ${r.canvas.padEnd(9)}  ${r.ms.toFixed(1).padStart(6)} ms/frame = ${(1000 / r.ms).toFixed(0).padStart(3)} fps render-limited${extra}`);
  await page.close();
}
console.log('GPU:', gpu);
await browser.close();
server.close();
