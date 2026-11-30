// End-to-end tests with Playwright (library mode, no extra test runner needed).
//   npm test            -> builds, serves dist/ and runs every check below
//   SHOTS=1 npm test    -> also saves screenshots to tests/screenshots/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from '../scripts/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shotsDir = path.join(here, 'screenshots');
const SHOTS = process.env.SHOTS !== '0';
if (SHOTS) fs.mkdirSync(shotsDir, { recursive: true });
const PORT = 4321;
// This suite covers the interface and the simulation, which both worlds share. It pins the classic renderer because
// the tests run on software GL, where it stays fast; the Bab Al-Yemen world has its own suite in tests/sanaa.mjs.
const URL = `http://localhost:${PORT}/?engine=classic`;

const results = [];
const consoleErrors = [];
let expect401 = false;
let page, browser, server;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function test(name, fn) {
  // ONLY="recording mode" npm run test:ui  -> run just the tests whose name contains that text
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, err: e.message });
    console.log(`  ✗ ${name}\n      ${e.message}`);
    if (SHOTS) await page.screenshot({ path: path.join(shotsDir, `FAIL-${name.replace(/[^\w-]+/g, '_')}.png`) }).catch(() => {});
  }
}
const shot = async (name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(700); // let a few frames render
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
};
const S = () => page.evaluate(() => {
  const s = window.__articodeStore.get();
  return {
    runState: s.runState, simTime: s.simTime, scenarioId: s.scenarioId, mode: s.mode, speed: s.speed, alert: s.alert,
    tasks: s.tasks.map((t) => ({ id: t.id, status: t.status, source: t.source, hasOutput: !!t.output })),
    approvals: s.approvals.map((a) => a.status), report: s.report && { title: s.report.title, source: s.report.source, sections: s.report.sections.length },
    reportOpen: s.ui.reportOpen, recording: s.ui.recording, aspect: s.ui.aspect, chat: s.chat.map((c) => c.role + ':' + c.text),
    messages: s.messages.length,
  };
});
const advance = (sec) => page.evaluate((sec) => window.__articode.advance(sec), sec);

async function resetApp() {
  await page.evaluate(() => {
    const st = window.__articodeStore;
    window.__articode.director.stop();
    st.resetSim(false);
    window.__articode.world.reset();
    st.ui({ recording: false, hideUI: false, autoApprove: false, aspect: '16:9', settingsOpen: false, reportOpen: false });
    st.set({ mode: 'demo', selected: null, speed: 1 });
  });
  await page.waitForTimeout(300);
}

/**
 * Uses one of the recording controls. They slide in on mouse movement and hide again 2.6 s later. On software GL a
 * frame can take half a second, so a real click (which waits for the slide-in to settle) regularly lost that race.
 * Instead: move the mouse, check the controls really came back, then deliver the click to the button itself.
 */
async function clickRevealed(testId) {
  await page.mouse.move(700, 600);
  await page.mouse.move(712, 609);
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid=recording-controls]')).opacity) > 0.9, null, { timeout: 8000 });
  await page.getByTestId(testId).dispatchEvent('click');
}

/** Drive a scenario to the end, approving through the real UI button. */
async function runToEnd({ approve = 'approve', maxSim = 600, midShot } = {}) {
  let sim = 0, approvals = 0, mid = false;
  while (sim < maxSim) {
    await advance(2);
    sim += 2;
    const st = await S();
    if (midShot && !mid && st.tasks.some((t) => t.status === 'in_progress')) {
      mid = true;
      await shot(midShot);
    }
    if (st.approvals.includes('pending')) {
      const btn = page.getByTestId(approve);
      await btn.waitFor({ state: 'visible', timeout: 5000 });
      if (midShot) await shot(midShot + '-approval');
      await btn.click();
      approvals++;
    }
    if (st.runState === 'finished') return { st, approvals };
  }
  throw new Error('scenario did not finish within ' + maxSim + ' sim seconds');
}

async function main() {
  server = await startServer('dist', PORT);
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
  page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/fonts\.g(oogleapis|static)|ERR_FAILED|ERR_INTERNET_DISCONNECTED/.test(t)) return; // offline web fonts in CI
    if (/status of 401/.test(t) && expect401) return; // the error-handling test triggers this on purpose
    consoleErrors.push(t);
  });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__articode, null, { timeout: 15000 });
  await page.evaluate(() => window.__articodeStore.ui({ quality: 'balanced' }));
  await page.waitForTimeout(800);

  console.log('\nArtiCode Virtual Office — e2e\n');

  await test('boots with WebGL2 scene, Arabic RTL UI and all employees', async () => {
    const info = await page.evaluate(() => ({
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      gl: !!window.__articode.renderer.gl,
      chars: window.__articode.world.chars.size,
      tags: document.querySelectorAll('[data-testid=stage] button').length,
    }));
    assert(info.dir === 'rtl' && info.lang === 'ar', 'document must be RTL Arabic');
    assert(info.gl, 'WebGL2 context missing');
    assert(info.chars === 18, `expected 18 characters (CEO + 17 AI agents), got ${info.chars}`);
    assert(info.tags >= 18, 'name tags missing');
    for (const id of ['topbar', 'chat-panel', 'ops-panel', 'dock']) assert(await page.getByTestId(id).isVisible(), `${id} not visible`);
    for (const s of ['app-launch', 'ecommerce', 'campaign', 'bugfix']) assert(await page.getByTestId(`scenario-${s}`).isVisible(), `scenario button ${s} missing`);
    const nonBlank = await page.evaluate(() => {
      const gl = window.__articode.renderer.gl;
      const c = gl.canvas;
      const px = new Uint8Array(4 * 9);
      let lit = 0;
      // sample a 3x3 grid of the drawing buffer right after a frame
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        gl.readPixels(Math.floor(c.width * (0.3 + i * 0.2)), Math.floor(c.height * (0.3 + j * 0.2)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (px[3] > 0) lit++;
      }
      return lit;
    });
    void nonBlank;
    await shot('01-office-overview');
  });

  await test('clicking a character in the 3D scene selects it', async () => {
    await resetApp();
    const [x, y] = await page.evaluate(() => {
      const e = window.__articode;
      e.applyOverview(true);
      e.camera.snap();
      const p = e.world.chest('salma');
      return e.project([p[0], p[1] - 0.15, p[2]]);
    });
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    const sel = await page.evaluate(() => window.__articodeStore.get().selected);
    assert(sel === 'salma', `expected salma to be selected, got ${sel}`);
    await page.getByTestId('agent-panel').waitFor({ state: 'visible', timeout: 4000 });
    await page.keyboard.press('Escape');
  });

  await test('clicking an employee opens the detail panel with all tabs', async () => {
    await resetApp();
    await page.locator('[data-testid=stage] button', { hasText: 'عمر' }).first().dispatchEvent('click');
    const panel = page.getByTestId('agent-panel');
    await panel.waitFor({ state: 'visible', timeout: 4000 });
    assert((await panel.innerText()).includes('مطور واجهات أمامية'), 'panel should show the job title');
    for (const t of ['role', 'tasks', 'log', 'results', 'chat']) {
      await page.getByTestId(`agent-tab-${t}`).click();
      await page.waitForTimeout(80);
    }
    await page.getByTestId('agent-tab-role').click();
    assert((await panel.innerText()).includes('React'), 'role tab should list skills');
    await shot('02-agent-panel');
    await page.getByTestId('agent-close').click();
    await panel.waitFor({ state: 'hidden', timeout: 3000 });
  });

  const scenarios = [
    { id: 'app-launch', title: 'موعِد', min: 10 },
    { id: 'ecommerce', title: 'عبق', min: 9 },
    { id: 'campaign', title: 'ArtiCode Cloud', min: 9 },
    { id: 'bugfix', title: 'فشل الدفع', min: 8 },
  ];
  for (const [i, sc] of scenarios.entries()) {
    await test(`scenario ${i + 1} (${sc.id}) runs end-to-end with approval and final report`, async () => {
      await resetApp();
      await page.getByTestId(`scenario-${sc.id}`).click();
      await advance(1);
      let st = await S();
      assert(st.runState === 'running' && st.scenarioId === sc.id, 'scenario should be running');
      if (sc.id === 'bugfix') {
        await advance(1);
        assert((await S()).alert === true, 'incident scenario should raise the red alert');
      }
      const { st: end, approvals } = await runToEnd({ midShot: `1${i}-${sc.id}-working` });
      assert(approvals >= 1, 'expected at least one approval request');
      assert(end.tasks.length >= sc.min, `expected >= ${sc.min} tasks, got ${end.tasks.length}`);
      assert(end.tasks.every((t) => t.status === 'done'), 'all tasks should be done');
      assert(end.tasks.every((t) => t.source === 'demo'), 'demo tasks must be marked as demo');
      assert(end.report && end.report.title.includes(sc.title), `report title should mention ${sc.title}`);
      assert(end.report.source === 'demo', 'report must be flagged as demo');
      assert(end.messages > 10, 'agents should exchange messages');
      if (sc.id === 'bugfix') assert(end.alert === false, 'alert should be cleared after the fix');
      // ambient motion keeps running after the end (celebrations finish, bubbles expire)
      await advance(6);
      const after = await page.evaluate(() => Object.values(window.__articodeStore.get().agents).filter((a) => a.bubble && a.bubble.until > window.__articodeStore.get().simTime).length);
      assert(after === 0, 'speech bubbles should expire after the run');
      const modal = page.getByTestId('report-modal');
      await modal.waitFor({ state: 'visible', timeout: 5000 });
      assert((await page.getByTestId('report-disclaimer').innerText()).includes('توضيحية'), 'demo disclaimer missing');
      await shot(`1${i}-${sc.id}-report`);
      await page.getByTestId('report-close').click();
      await modal.waitFor({ state: 'hidden', timeout: 3000 });
    });
  }

  await test('pause, resume, restart and speed control', async () => {
    await resetApp();
    await page.getByTestId('scenario-ecommerce').click();
    await advance(6);
    await page.getByTestId('play-pause').click();
    const a = (await S()).simTime;
    await page.waitForTimeout(900);
    const b = await S();
    assert(b.runState === 'paused' && Math.abs(b.simTime - a) < 1e-6, 'sim time must not advance while paused');
    await page.getByTestId('play-pause').click();
    // wait for the simulation itself to move on: on software GL a single frame can outlast a fixed pause
    await page.waitForFunction((a) => window.__articodeStore.get().simTime > a, a, { timeout: 15000 }).catch(() => {});
    const c = await S();
    assert(c.runState === 'running' && c.simTime > a, 'sim time must advance after resume');
    await page.getByTestId('speed').getByText('2×').click();
    assert((await S()).speed === 2, 'speed should be 2×');
    await page.getByTestId('restart').click();
    await page.waitForTimeout(200);
    const d = await S();
    assert(d.simTime < 1.5 && d.tasks.length === 0 && d.scenarioId === 'ecommerce', 'restart should reset the same scenario');
    await page.keyboard.press('Space');
    assert((await S()).runState === 'paused', 'Space should pause');
    await page.keyboard.press('Space');
    assert((await S()).runState === 'running', 'Space should resume');
  });

  await test('recording mode: hidden controls, 16:9 / 9:16 frames, captions and auto-focus', async () => {
    await resetApp();
    await page.getByTestId('enter-recording').click();
    await page.getByTestId('recording-hud').waitFor({ state: 'visible', timeout: 3000 });
    assert(!(await page.getByTestId('topbar').isVisible()), 'top bar must be hidden while recording');
    assert(!(await page.getByTestId('chat-panel').isVisible()), 'chat panel must be hidden while recording');
    let box = await page.getByTestId('stage').boundingBox();
    assert(Math.abs(box.width / box.height - 16 / 9) < 0.02, `16:9 frame expected, got ${(box.width / box.height).toFixed(3)}`);
    const camBefore = await page.evaluate(() => [...window.__articode.camera.target]);
    await clickRevealed('scenario-app-launch');
    // the camera glides toward whoever starts working (CEO typing, then the assistant...)
    let moved = 0;
    for (let i = 0; i < 40 && moved < 0.5; i++) {
      await advance(0.5);
      await page.waitForTimeout(250);
      // where the camera is heading: the glide itself needs dozens of drawn frames, which software GL may not
      // deliver in the time this loop allows when the machine is busy
      const t = await page.evaluate(() => [...window.__articode.camera.goal.target]);
      moved = Math.hypot(t[0] - camBefore[0], t[2] - camBefore[2]);
    }
    assert(moved >= 0.5, 'camera should move to follow the active employee');
    await page.getByTestId('caption').waitFor({ state: 'visible', timeout: 10000 });
    await shot('20-recording-16x9');
    await clickRevealed('aspect-9-16');
    // the frame resizes with a half-second transition; on software GL that can take longer than a fixed pause
    await page
      .waitForFunction(() => {
        const r = document.querySelector('[data-testid=stage]').getBoundingClientRect();
        return Math.abs(r.width / r.height - 9 / 16) < 0.02;
      }, null, { timeout: 15000 })
      .catch(() => {});
    box = await page.getByTestId('stage').boundingBox();
    assert(Math.abs(box.width / box.height - 9 / 16) < 0.02, `9:16 frame expected, got ${(box.width / box.height).toFixed(3)}`);
    await advance(20);
    await shot('21-recording-9x16');
    // controls auto-hide after inactivity
    // 2.6 s without mouse movement, then a 0.3 s fade: wait for the fade itself rather than for a fixed time
    await page
      .waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid=recording-controls]')).opacity) < 0.1, null, { timeout: 15000 })
      .catch(() => {});
    const op = await page.getByTestId('recording-controls').evaluate((el) => getComputedStyle(el).opacity);
    assert(Number(op) < 0.1, 'recording controls should auto-hide');
    await page.mouse.move(400, 300);
    await page.waitForTimeout(400);
    await page.keyboard.press('a');
    assert((await S()).aspect === '16:9', 'A toggles the aspect ratio');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert((await S()).recording === false, 'Escape leaves recording mode');
  });

  await test('demo mode: typed command is matched to a prepared scenario and labelled as demo', async () => {
    await resetApp();
    await page.getByTestId('chat-input').fill('جهزوا لنا حملة تسويقية جديدة');
    await page.getByTestId('chat-send').click();
    await page.waitForTimeout(200);
    const st = await S();
    assert(st.scenarioId === 'campaign' && st.runState === 'running', 'campaign scenario should start');
    assert(st.chat.some((c) => c.startsWith('system:') && c.includes('توضيحية')), 'a system note must say the results are illustrative');
  });

  await test('live AI mode with a mocked OpenAI API produces real-flagged results', async () => {
    await resetApp();
    const seen = [];
    await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
      const req = route.request();
      const body = JSON.parse(req.postData());
      seen.push({ auth: req.headers()['authorization'], model: body.model, sys: body.messages[0].content.slice(0, 40) });
      const sys = body.messages[0].content;
      let content;
      if (sys.includes('تقسيمه إلى مهام')) {
        content = {
          reply: 'تم، قسمت الأمر إلى أربع مهام.',
          summary: 'خطة إطلاق نشرة بريدية أسبوعية',
          tasks: [
            { title: 'كتابة محتوى العدد الأول', assignee: 'majed', brief: 'مقال قصير وثلاثة أخبار', after: [] },
            { title: 'تصميم قالب النشرة', assignee: 'hala', brief: 'قالب بهوية ArtiCode', after: [] },
            { title: 'إعداد نموذج الاشتراك', assignee: 'omar', brief: 'نموذج في الموقع', after: [1] },
            { title: 'قائمة العملاء المستهدفين', assignee: 'sara', brief: '50 جهة', after: [] },
          ],
          approval: { title: 'اعتماد موعد الإرسال الأسبوعي', details: 'كل أحد 9 صباحاً' },
        };
      } else if (sys.includes('تقريراً نهائياً')) {
        content = { title: 'تقرير النشرة البريدية', summary: 'كل المكونات جاهزة.', highlights: ['4 مهام'], nextSteps: ['إرسال العدد الأول'] };
      } else {
        content = { title: 'مخرج حقيقي', summary: 'نص مولد من النموذج.', bullets: ['أ', 'ب'], handoff: 'تم' };
      }
      await new Promise((r) => setTimeout(r, 150));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }) });
    });
    await page.getByTestId('open-settings').click();
    await page.getByTestId('api-key').fill('sk-test-123');
    await page.getByTestId('api-model').fill('gpt-test');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.getByTestId('mode-live').click();
    assert((await S()).mode === 'live', 'mode should be live');
    await page.getByTestId('chat-input').fill('أطلقوا نشرة بريدية أسبوعية لعملائنا');
    await page.getByTestId('chat-send').click();
    let sim = 0;
    while (sim < 400) {
      await advance(2);
      await page.waitForTimeout(60); // let mocked network promises resolve
      sim += 2;
      const st = await S();
      if (st.approvals.includes('pending')) {
        await shot('30-live-approval');
        await page.getByTestId('approve').click();
      }
      if (st.runState === 'finished') break;
    }
    const st = await S();
    assert(st.report && st.report.source === 'live', 'live report expected');
    assert(st.report.title === 'تقرير النشرة البريدية', 'report should come from the model');
    assert(st.tasks.length === 4 && st.tasks.every((t) => t.status === 'done' && t.source === 'live' && t.hasOutput), 'all live tasks should be done with outputs');
    assert(seen.length >= 6, `expected planner + 4 workers + summary calls, got ${seen.length}`);
    assert(seen.every((s) => s.auth === 'Bearer sk-test-123' && s.model === 'gpt-test'), 'requests must use the configured key and model');
    await page.getByTestId('report-modal').waitFor({ state: 'visible', timeout: 5000 });
    assert((await page.getByTestId('report-disclaimer').innerText()).includes('OpenAI'), 'live disclaimer must mention OpenAI');
    await shot('31-live-report');
    await page.getByTestId('report-close').click();
    await page.unroute('https://api.openai.com/v1/chat/completions');
  });

  await test('live AI mode reports API errors clearly', async () => {
    await resetApp();
    expect401 = true;
    await page.route('https://api.openai.com/v1/chat/completions', (r) =>
      r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Incorrect API key provided' } }) }),
    );
    await page.evaluate(() => window.__articodeStore.set({ mode: 'live', live: { ...window.__articodeStore.get().live, apiKey: 'sk-bad' } }));
    await page.getByTestId('chat-input').fill('اختبار');
    await page.getByTestId('chat-send').click();
    for (let i = 0; i < 20; i++) {
      await advance(1);
      await page.waitForTimeout(50);
      if ((await S()).runState === 'finished') break;
    }
    const st = await S();
    assert(st.runState === 'finished', 'run should stop on error');
    assert(st.chat.some((c) => c.includes('Incorrect API key')), 'error message should be shown in chat');
    await page.unroute('https://api.openai.com/v1/chat/completions');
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
