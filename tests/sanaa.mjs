// End-to-end checks for the Bab Al-Yemen world (the Three.js render layer around the same office and simulation).
// The classic suites (run.mjs, server.mjs) pin `?engine=classic`; this one covers what the new world adds.
//   npm run test:sanaa
// Uses the real graphics card on Windows (the scene is far too heavy for software rendering to be a fair test);
// set SANAA_SW=1 to force software GL, e.g. on a CI machine without a GPU.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../scripts/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shotsDir = path.join(here, 'screenshots');
const SHOTS = process.env.SHOTS !== '0';
if (SHOTS) fs.mkdirSync(shotsDir, { recursive: true });
const PORT = 4323;
const URL = `http://localhost:${PORT}/?adapt=0`; // no ?engine: the Sana'a world must be the default
const SOFTWARE = process.env.SANAA_SW === '1' || process.platform !== 'win32';
const SLOW = SOFTWARE ? 12 : 1; // software GL needs seconds per frame

const results = [];
const consoleErrors = [];
let page, browser, server;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name}\n      ${e.message}`);
    if (SHOTS) await page.screenshot({ path: path.join(shotsDir, `FAIL-sanaa-${name.replace(/[^\w-]+/g, '_')}.png`) }).catch(() => {});
  }
}
const shot = async (name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500 * SLOW);
  await page.screenshot({ path: path.join(shotsDir, `sanaa-${name}.png`), timeout: 120000 });
};
const E = (fn, arg) => page.evaluate(fn, arg);
const waitFor = (fn, ms = 15000) => page.waitForFunction(fn, null, { timeout: ms * SLOW });
/** Reads the picture straight after a frame is drawn and counts how many different colours a grid of samples has. */
const colours = () =>
  E(
    () =>
      new Promise((resolve) => {
        const e = window.__articode, gl = e.renderer.gl;
        const off = e.onFrame(() => {
          off();
          const seen = new Set(), px = new Uint8Array(4), c = gl.canvas;
          for (let i = 1; i < 16; i++)
            for (let j = 1; j < 9; j++) {
              gl.readPixels(Math.floor((c.width * i) / 16), Math.floor((c.height * j) / 9), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
              seen.add((px[0] >> 3) + '-' + (px[1] >> 3) + '-' + (px[2] >> 3));
            }
          resolve(seen.size);
        });
      }),
  );

async function main() {
  server = await startServer('dist', PORT);
  browser = await chromium.launch({
    args: SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--force_high_performance_gpu', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
  page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/fonts\.g(oogleapis|static)|ERR_FAILED|ERR_INTERNET_DISCONNECTED/.test(t)) return; // offline web fonts in CI
    consoleErrors.push(t);
  });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__articode, null, { timeout: 60000 * SLOW });

  console.log(`\nArtiCode — Bab Al-Yemen world e2e (${SOFTWARE ? 'software GL' : 'GPU'})\n`);

  await test('the Sana\'a world is the default and opens on the district', async () => {
    const info = await E(() => {
      const e = window.__articode;
      return { kind: e.kind, gl: !!e.renderer.gl, chars: e.world.chars.size, view: e.view, dir: document.documentElement.dir };
    });
    assert(info.kind === 'sanaa', `expected the sanaa engine by default, got ${info.kind}`);
    assert(info.gl, 'WebGL2 context missing');
    assert(info.chars === 18, `expected 18 characters, got ${info.chars}`);
    assert(info.dir === 'rtl', 'document must be RTL');
    assert(info.view === 'district', `the opening shot should be the district, got ${info.view}`);
    await waitFor(() => window.__articode.exterior === true);
    assert((await colours()) > 25, 'the district picture looks blank');
    // from outside, the building is closed: no name tags floating over its roof
    assert(!(await page.locator('[data-testid=stage] button', { hasText: 'عمر' }).first().isVisible()), 'name tags must be hidden in the exterior view');
    await shot('01-district');
  });

  await test('the camera glides into the office and the building opens', async () => {
    await waitFor(() => window.__articode.view === 'office' && window.__articode.exterior === false && Math.abs(window.__articode.camera.zoom - window.__articode.camera.goal.zoom) < 0.3, 30000);
    assert((await colours()) > 25, 'the office picture looks blank');
    assert(await page.locator('[data-testid=stage] button', { hasText: 'عمر' }).first().isVisible(), 'name tags must be back inside the office');
    for (const id of ['topbar', 'chat-panel', 'ops-panel', 'dock', 'district-view']) assert(await page.getByTestId(id).isVisible(), `${id} not visible`);
    await shot('02-office');
  });

  await test('the streets are alive: a crowd in the old city, traffic on the plaza road', async () => {
    const people = await E(() => window.__articode.renderer.stats.people);
    assert(people >= 150, `expected a street crowd of at least 150, got ${people}`);
    // Out on the plaza road, well away from the office: with nothing parked in view, the picture only changes
    // if people walk and vehicles drive. Compare two frames a moment apart.
    const grab = () =>
      E(
        () =>
          new Promise((resolve) => {
            const e = window.__articode, gl = e.renderer.gl;
            const off = e.onFrame(() => {
              off();
              const c = gl.canvas, px = new Uint8Array(4), out = [];
              for (let i = 1; i < 40; i++)
                for (let j = 1; j < 22; j++) {
                  gl.readPixels(Math.floor((c.width * i) / 40), Math.floor((c.height * j) / 22), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
                  out.push(px[0], px[1], px[2]);
                }
              resolve(out);
            });
          }),
      );
    await E(() => {
      const e = window.__articode;
      window.__articodeStore.ui({ autoFocus: false });
      const g = e.camera.goal;
      g.target = [-40, -4.2, -16]; // the plaza outside the gate, in the engine's coordinates
      g.zoom = 16;
      g.yaw = -Math.PI / 4;
      e.camera.snap();
    });
    await page.waitForTimeout(700 * SLOW);
    const a = await grab();
    await page.waitForTimeout(1600 * SLOW);
    const b = await grab();
    let changed = 0;
    for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) changed++;
    assert(changed >= 4, `the plaza looks frozen: only ${changed} of ${a.length / 3} sample points changed`);
    await shot('06-plaza-life');
    await E(() => {
      window.__articodeStore.ui({ autoFocus: true });
      window.__articode.applyOverview(true);
    });
  });

  await test('clicking a character in the scene selects it', async () => {
    const [x, y] = await E(() => {
      const e = window.__articode;
      e.applyOverview(true);
      e.camera.snap();
      const p = e.world.chest('salma');
      return e.project([p[0], p[1] - 0.15, p[2]]);
    });
    await page.mouse.click(x, y);
    await page.waitForTimeout(300 * SLOW);
    const sel = await E(() => window.__articodeStore.get().selected);
    assert(sel === 'salma', `expected salma to be selected, got ${sel}`);
    await page.getByTestId('agent-panel').waitFor({ state: 'visible', timeout: 4000 * SLOW });
    await page.keyboard.press('Escape');
  });

  await test('B steps through district, souq facade and office', async () => {
    await E(() => window.__articodeStore.set({ selected: null }));
    await page.keyboard.press('b');
    await waitFor(() => window.__articode.view === 'district' && window.__articode.exterior === true, 30000);
    await page.keyboard.press('b');
    await waitFor(() => window.__articode.view === 'street' && window.__articode.exterior === false, 30000);
    await waitFor(() => Math.abs(window.__articode.camera.zoom - window.__articode.camera.goal.zoom) < 0.3, 30000);
    const yaw = await E(() => window.__articode.camera.goal.yaw);
    assert(Math.abs(yaw - (5 * Math.PI) / 4) < 0.01, `street view should look from the souq side, yaw ${yaw}`);
    assert((await colours()) > 25, 'the street-facade picture looks blank');
    await shot('03-street-facade');
    await page.keyboard.press('b');
    await waitFor(() => window.__articode.view === 'office', 30000);
  });

  await test('every seat and meeting place stays reachable round the Sana\'ani furniture', async () => {
    // The majlis benches, the flag and the coffee sacks take floor space the classic office leaves free.
    // A route that the path-finder cannot complete comes back as one straight line through furniture.
    const broken = await E(() => {
      const e = window.__articode, nav = e.office.nav;
      const spots = [...e.world.chars.values()].map((c) => ({ name: c.def.id, x: c.home.ax, z: c.home.az }));
      // in front of the CEO's desk, inside the meeting-room door, behind both rows of the table, at its head
      spots.push({ name: 'ceo-guest', x: -8.3, z: -6.15 }, { name: 'meeting-door', x: 1.7, z: -4.6 }, { name: 'meeting-back-left', x: 3.67, z: -8.7 }, { name: 'meeting-back-right', x: 7.37, z: -8.7 }, { name: 'meeting-front', x: 4.9, z: -5.3 }, { name: 'meeting-head', x: 8.25, z: -6.05 });
      const bad = [];
      for (const a of spots)
        for (const b of spots) {
          if (a === b) continue;
          const path = nav.findPath(a.x, a.z, b.x, b.z);
          for (let i = 1; i < path.length; i++)
            if (!nav.lineFree(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1])) {
              bad.push(`${a.name} -> ${b.name}`);
              break;
            }
        }
      return bad;
    });
    assert(broken.length === 0, `no walkable route: ${broken.slice(0, 8).join(', ')}${broken.length > 8 ? ` (+${broken.length - 8} more)` : ''}`);
  });

  for (const id of ['app-launch', 'ecommerce', 'campaign', 'bugfix']) {
    await test(`scenario ${id} runs to its final report in the new world`, async () => {
      await E(() => {
        const e = window.__articode, st = window.__articodeStore;
        e.director.stop();
        st.resetSim(false);
        e.world.reset();
        e.applyOverview(true);
        st.ui({ autoApprove: true, reportOpen: false });
        st.set({ mode: 'demo', selected: null, speed: 1 });
      });
      await page.getByTestId(`scenario-${id}`).click();
      let st, mid = false;
      for (let sim = 0; sim < 600; sim += 2) {
        await E(() => window.__articode.advance(2));
        st = await E(() => {
          const s = window.__articodeStore.get();
          return { runState: s.runState, working: s.tasks.some((t) => t.status === 'in_progress'), done: s.tasks.filter((t) => t.status === 'done').length, total: s.tasks.length, report: !!s.report };
        });
        if (!mid && st.working && sim > 40) {
          mid = true;
          if (id === 'app-launch') await shot('04-scenario-running');
        }
        if (st.runState === 'finished') break;
        if (sim % 20 === 0) await page.waitForTimeout(60); // let real time pass for the auto-approval
      }
      assert(st.runState === 'finished', `scenario did not finish: ${JSON.stringify(st)}`);
      assert(st.total > 0 && st.done === st.total, `all tasks should be done, got ${st.done}/${st.total}`);
      assert(st.report, 'final report missing');
      assert((await colours()) > 25, 'the picture went blank during the scenario');
      await E(() => window.__articodeStore.ui({ reportOpen: false, autoApprove: false }));
    });
  }

  await test('balanced quality and the 9:16 recording frame both draw', async () => {
    await E(() => window.__articodeStore.ui({ quality: 'balanced' }));
    await page.waitForTimeout(600 * SLOW);
    assert((await colours()) > 25, 'balanced quality looks blank');
    await E(() => window.__articodeStore.ui({ recording: true, aspect: '9:16' }));
    await page.waitForTimeout(1500 * SLOW);
    const box = await page.getByTestId('stage').boundingBox();
    assert(Math.abs(box.width / box.height - 9 / 16) < 0.02, `9:16 frame expected, got ${(box.width / box.height).toFixed(3)}`);
    assert((await colours()) > 25, 'portrait frame looks blank');
    await shot('05-portrait');
    await E(() => window.__articodeStore.ui({ recording: false, aspect: '16:9', quality: 'high' }));
  });

  await test('Settings switches back to the classic office', async () => {
    await E(() => window.__articodeStore.ui({ settingsOpen: true }));
    await page.getByTestId('scene-sanaa').click();
    await page.waitForFunction(() => window.__articode?.kind === 'classic', null, { timeout: 30000 * SLOW });
    assert(!(await page.getByTestId('district-view').isVisible().catch(() => false)), 'the district button belongs to the Sana\'a world only');
  });

  await test('no console errors during the whole session', async () => {
    assert(consoleErrors.length === 0, 'console errors:\n' + consoleErrors.join('\n'));
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed${SHOTS ? ` — screenshots in ${path.relative(process.cwd(), shotsDir)}/` : ''}\n`);
  await browser.close();
  server.close();
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await browser?.close();
  server?.close();
  process.exit(1);
});
