// Integration tests for the ArtiCode server + WhatsApp Cloud API + the office UI.
// OpenAI and Meta's Graph API are replaced by a local mock, so no keys or network are needed.
//   npm run test:server
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const shotsDir = path.join(here, 'screenshots');
fs.mkdirSync(shotsDir, { recursive: true });
const MOCK = 9901, APP = 9902;
const CEO = '966500000001';
const SECRET = 'app-secret';
const TOKEN = 'dash-token-123';
const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'articode-'));
const GH_SECRET = 'gh-secret';
const GH_REPO = 'acme/web';

// ------------------------------------------------------------------ mock OpenAI + Graph API
const sent = []; // WhatsApp messages sent by the server
const uploads = [];
let aiCalls = 0;
let plannerFor = 'normal';
// ---- GitHub mock state
const gh = { calls: [], refs: new Map([['main', 'sha-main']]), commits: [], pulls: [], comments: [], merges: [], toolReqs: [] };
const ghFiles = { 'README.md': '# Acme web\n', 'src/app.ts': 'export const app = 1;\n' };
const toolCall = (name, args, n) => ({ choices: [{ message: { content: null, tool_calls: [{ id: `call_${n}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
const AGENT_SCRIPTS = {
  عمر: [
    ['list_files', {}],
    ['read_file', { path: 'README.md' }],
    ['commit_changes', { message: 'Tweak CI', files: [{ path: '.github/workflows/ci.yml', content: 'on: push' }] }],
    ['commit_changes', { message: 'Add greeting component', files: [{ path: 'src/greeting.ts', content: 'export const hi = () => "hi";\n' }] }],
    ['open_pull_request', { title: 'Add greeting component', body: 'Adds `src/greeting.ts`.' }],
    ['finish', { title: 'مكون الترحيب', summary: 'أضفت المكون وفتحت PR.', bullets: ['src/greeting.ts'], content: '## التغييرات\n- src/greeting.ts' }],
  ],
  سارة: [
    ['commit_changes', { message: 'x', files: [{ path: 'README.md', content: 'hacked' }] }],
    ['comment', { number: 5, body: 'ملاحظات العملاء: يفضلون ترحيباً بالاسم.' }],
    ['finish', { title: 'ملاحظات العملاء', summary: 'علّقت على الـ Issue.', content: 'تعليق على #5' }],
  ],
};
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    const json = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (req.url === '/v1/chat/completions') {
      aiCalls++;
      const b = JSON.parse(body);
      assert(req.headers.authorization === 'Bearer sk-test', 'server must send the OpenAI key');
      const sys = b.messages[0].content;
      if (b.tools) {
        // an agent working in the repository with tools
        const name = Object.keys(AGENT_SCRIPTS).find((n) => sys.startsWith(`أنت "${n}"`));
        const step = b.messages.filter((m) => m.role === 'tool').length;
        gh.toolReqs.push({ agent: name, step, tools: b.tools.map((t) => t.function.name), last: b.messages.filter((m) => m.role === 'tool').at(-1)?.content ?? '' });
        const script = AGENT_SCRIPTS[name] ?? [['finish', { title: 'مخرج', summary: 'تم.', content: 'تم.' }]];
        const [tool, args] = script[Math.min(step, script.length - 1)];
        await new Promise((r) => setTimeout(r, 60));
        return json(200, toolCall(tool, args, step));
      }
      let content;
      if (sys.includes('تقسيمه إلى مهام'))
        content =
          plannerFor === 'slow'
            ? { reply: 'حاضر.', summary: 'مهمة طويلة', tasks: [{ title: 'بحث مطوّل', assignee: 'tarek', brief: 'تحليل', after: [] }], approval: null }
            : plannerFor === 'github'
              ? {
                  reply: 'سأكلف عمر بالتنفيذ وسارة بملاحظات العملاء.',
                  summary: 'تنفيذ Issue #5',
                  tasks: [
                    { title: 'إضافة مكون الترحيب', assignee: 'omar', brief: 'نفذ المطلوب وافتح PR', after: [], repo: 'acme/web' },
                    { title: 'ملاحظات العملاء', assignee: 'sara', brief: 'علّقي على الـ Issue', after: [], repo: 'acme/web' },
                  ],
                  approval: null,
                }
              : {
                reply: 'تم، وزعت المهمة على ثلاثة من الفريق.',
                summary: 'خطة منشور إطلاق على لينكدإن',
                tasks: [
                  { title: 'كتابة نص المنشور', assignee: 'majed', brief: 'نص عربي جذاب', after: [] },
                  { title: 'تصميم صورة المنشور', assignee: 'hala', brief: 'وصف التصميم', after: [0] },
                  { title: 'قائمة جهات للتواصل', assignee: 'sara', brief: '10 جهات', after: [] },
                ],
                approval: { title: 'اعتماد نشر المنشور', details: 'النشر يوم الأحد 10 صباحاً' },
              };
      else if (sys.includes('تقريراً نهائياً') && plannerFor === 'github') content = { title: 'تقرير تنفيذ Issue #5', summary: 'أضاف عمر المكون ودُمج بعد موافقتك.', highlights: ['PR مدموج'], nextSteps: ['اختبار الصفحة'] };
      else if (sys.includes('تقريراً نهائياً')) content = { title: 'تقرير منشور الإطلاق', summary: 'المنشور والتصميم وقائمة الجهات جاهزة.', highlights: ['3 مخرجات حقيقية'], nextSteps: ['النشر يوم الأحد'] };
      else content = { title: 'مخرج حقيقي', summary: 'ملخص المخرج.', bullets: ['نقطة 1', 'نقطة 2'], content: '## المخرج\n\n- بند أول\n- بند ثانٍ\n\n**نص** كامل للمنشور.' };
      await new Promise((r) => setTimeout(r, plannerFor === 'slow' ? 4000 : 250));
      return json(200, { choices: [{ message: { content: JSON.stringify(content) } }] });
    }
    const m = req.url.match(/^\/v26\.0\/PHONE123\/(messages|media)$/);
    if (m) {
      assert(req.headers.authorization === 'Bearer wa-token', 'server must send the WhatsApp token');
      if (m[1] === 'media') {
        uploads.push({ size: body.length, hasFile: body.includes('filename=') });
        return json(200, { id: `media-${uploads.length}` });
      }
      const msg = JSON.parse(body);
      if (msg.status === 'read') return json(200, { success: true });
      sent.push(msg);
      return json(200, { messages: [{ id: `wamid.${sent.length}` }] });
    }
    if (req.url.startsWith('/gh/')) return githubMock(req, body, json);
    json(404, { error: 'mock: unknown ' + req.url });
  });
});

function githubMock(req, body, json) {
  assert(req.headers.authorization === 'Bearer gh-token', 'server must send the GitHub token');
  const u = new URL(req.url, 'http://x');
  const p = decodeURIComponent(u.pathname.slice(3));
  const b = body ? JSON.parse(body) : null;
  const M = req.method;
  gh.calls.push(`${M} ${p}`);
  const R = `/repos/${GH_REPO}`;
  if (M === 'GET' && p === '/user') return json(200, { login: 'acme-bot' });
  if (M === 'GET' && p === R) return json(200, { default_branch: 'main', private: true, html_url: `https://github.com/${GH_REPO}`, description: null });
  if (M === 'GET' && p.startsWith(`${R}/git/trees/`)) return json(200, { tree: Object.entries(ghFiles).map(([path, c]) => ({ path, type: 'blob', size: c.length })), truncated: false });
  if (M === 'GET' && p.startsWith(`${R}/contents/`)) {
    const f = p.slice(`${R}/contents/`.length);
    if (!(f in ghFiles)) return json(404, { message: 'Not Found' });
    return json(200, { type: 'file', encoding: 'base64', content: Buffer.from(ghFiles[f]).toString('base64'), sha: 'blob1' });
  }
  if (M === 'GET' && p.startsWith(`${R}/git/ref/heads/`)) {
    const br = p.slice(`${R}/git/ref/heads/`.length);
    return gh.refs.has(br) ? json(200, { object: { sha: gh.refs.get(br) } }) : json(404, { message: 'Not Found' });
  }
  if (M === 'POST' && p === `${R}/git/refs`) {
    gh.refs.set(b.ref.replace('refs/heads/', ''), b.sha);
    return json(201, { ref: b.ref });
  }
  if (M === 'GET' && p.startsWith(`${R}/git/commits/`)) return json(200, { tree: { sha: 'tree-' + p.split('/').pop() } });
  if (M === 'POST' && p === `${R}/git/trees`) return json(201, { sha: 'tree-new', _files: b.tree.map((t) => t.path) });
  if (M === 'POST' && p === `${R}/git/commits`) {
    const sha = `c${gh.commits.length + 1}000000`;
    gh.commits.push({ sha, message: b.message, author: b.author, parents: b.parents });
    return json(201, { sha, html_url: `https://github.com/${GH_REPO}/commit/${sha}` });
  }
  if (M === 'PATCH' && p.startsWith(`${R}/git/refs/heads/`)) {
    const br = p.slice(`${R}/git/refs/heads/`.length);
    gh.refs.set(br, b.sha);
    gh.calls.push(`UPDATE-REF ${br}`);
    return json(200, { ref: br });
  }
  if (M === 'POST' && p === `${R}/pulls`) {
    const number = 41 + gh.pulls.length;
    gh.pulls.push({ number, ...b });
    return json(201, { number, html_url: `https://github.com/${GH_REPO}/pull/${number}`, title: b.title });
  }
  const mm = p.match(new RegExp(`^${R}/pulls/(\\d+)/merge$`));
  if (M === 'PUT' && mm) {
    gh.merges.push(Number(mm[1]));
    return json(200, { merged: true, sha: 'merge-sha', message: 'merged' });
  }
  const cm = p.match(new RegExp(`^${R}/issues/(\\d+)/comments$`));
  if (M === 'POST' && cm) {
    gh.comments.push({ number: Number(cm[1]), body: b.body });
    return json(201, { id: 900 + gh.comments.length, html_url: `https://github.com/${GH_REPO}/issues/${cm[1]}#issuecomment-${900 + gh.comments.length}` });
  }
  if (M === 'POST' && /\/reactions$/.test(p)) return json(201, {});
  if (M === 'GET' && cm) return json(200, []);
  if (M === 'GET' && /\/issues\/\d+$/.test(p)) return json(200, { number: 5, title: 'Add a greeting component', body: 'We need a greeting.', state: 'open', user: { login: 'ceo-dev' } });
  return json(404, { message: 'mock: unknown github ' + M + ' ' + p });
}

// ------------------------------------------------------------------ helpers
const results = [];
function assert(c, m) {
  if (!c) throw new Error(m);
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
    if (page) await page.screenshot({ path: path.join(shotsDir, `FAIL-server-${name.replace(/[^\w-]+/g, '_')}.png`) }).catch(() => {});
  }
}
const until = async (fn, ms = 15000, step = 100) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, step));
  }
  throw new Error('timeout waiting for condition');
};
const appUrl = (p) => `http://localhost:${APP}${p}`;
/** Fast-forward the office simulation, letting promises (server events) settle between steps. */
const ff = (sec) =>
  page.evaluate(async (sec) => {
    for (let i = 0; i < sec * 2; i++) {
      window.__articode.advance(0.5);
      await new Promise((r) => setTimeout(r, 0));
    }
  }, sec);
async function webhook(payload, { sign = true } = {}) {
  const raw = JSON.stringify(payload);
  const headers = { 'Content-Type': 'application/json' };
  if (sign) headers['X-Hub-Signature-256'] = 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
  return fetch(appUrl('/webhook/whatsapp'), { method: 'POST', headers, body: raw });
}
let msgId = 0;
const waText = (text, from = CEO) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ id: `wamid.in.${++msgId}`, from, type: 'text', text: { body: text } }] } }] }],
});
const waButton = (id, title) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { messages: [{ id: `wamid.in.${++msgId}`, from: CEO, type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } }] } }] }],
});
let ghDelivery = 0;
async function ghWebhook(event, payload, { sign = true } = {}) {
  const raw = JSON.stringify(payload);
  const headers = { 'Content-Type': 'application/json', 'X-GitHub-Event': event, 'X-GitHub-Delivery': `d-${++ghDelivery}` };
  if (sign) headers['X-Hub-Signature-256'] = 'sha256=' + crypto.createHmac('sha256', GH_SECRET).update(raw).digest('hex');
  return fetch(appUrl('/webhook/github'), { method: 'POST', headers, body: raw });
}
const ghIssue = { number: 5, title: 'Add a greeting component', body: 'We need a greeting.', html_url: `https://github.com/acme/web/issues/5`, user: { login: 'ceo-dev' } };
const ghLabeled = (sender, label = 'articode') => ({ action: 'labeled', label: { name: label }, issue: ghIssue, repository: { full_name: GH_REPO }, sender: { login: sender, type: 'User' } });
const ghComment = (sender, body) => ({ action: 'created', comment: { id: 77, body }, issue: ghIssue, repository: { full_name: GH_REPO }, sender: { login: sender, type: 'User' } });
const api = (p, init = {}) => fetch(appUrl(p), { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
const texts = () => sent.filter((m) => m.type === 'text').map((m) => m.text.body);

// ------------------------------------------------------------------ run
let page, browser, app;
async function main() {
  await new Promise((r) => mock.listen(MOCK, r));
  app = spawn(process.execPath, [path.join(root, 'server-dist/server.mjs')], {
    env: {
      ...process.env,
      ARTICODE_ROOT: dataRoot,
      ENV_FILE: 'none.env',
      WEB_DIR: path.join(root, 'dist'),
      PORT: String(APP),
      DASHBOARD_TOKEN: TOKEN,
      OPENAI_API_KEY: 'sk-test',
      OPENAI_BASE_URL: `http://localhost:${MOCK}/v1`,
      WHATSAPP_TOKEN: 'wa-token',
      WHATSAPP_PHONE_NUMBER_ID: 'PHONE123',
      WHATSAPP_VERIFY_TOKEN: 'verify-me',
      WHATSAPP_APP_SECRET: SECRET,
      WHATSAPP_ALLOWED_NUMBERS: `+${CEO}`,
      WHATSAPP_GRAPH_URL: `http://localhost:${MOCK}`,
      GITHUB_TOKEN: 'gh-token',
      GITHUB_REPOS: `https://github.com/${GH_REPO}`,
      GITHUB_API_URL: `http://localhost:${MOCK}/gh`,
      GITHUB_WEBHOOK_SECRET: GH_SECRET,
      GITHUB_ALLOWED_USERS: '@CEO-dev',
      GITHUB_ACCESS_FILE: 'none.json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  app.stdout.on('data', (d) => (log += d));
  app.stderr.on('data', (d) => (log += d));
  await until(async () => (await fetch(appUrl('/api/health')).catch(() => null))?.ok, 10000);

  console.log('\nArtiCode server + WhatsApp — integration\n');

  await test('health, auth and webhook verification', async () => {
    const h = await (await fetch(appUrl('/api/health'))).json();
    assert(h.service === 'articode' && h.openai && h.whatsapp.enabled && h.whatsapp.signed, 'health should report OpenAI + WhatsApp');
    assert(h.github?.enabled && h.github.repos === 1 && h.github.login === 'acme-bot', 'health should report GitHub');
    assert((await fetch(appUrl('/api/runs'))).status === 401, 'API must require the dashboard token');
    assert((await api('/api/runs')).status === 200, 'token should be accepted');
    const ok = await fetch(appUrl('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42'));
    assert(ok.status === 200 && (await ok.text()) === '42', 'verification must echo the challenge');
    const bad = await fetch(appUrl('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42'));
    assert(bad.status === 403, 'wrong verify token must be refused');
  });

  await test('webhook security: unsigned payloads and unknown numbers are ignored', async () => {
    const r = await webhook(waText('ابدأ مهمة'), { sign: false });
    assert(r.status === 401, 'unsigned webhook must be rejected');
    await webhook(waText('ابدأ مهمة غريبة', '15550001111'));
    await new Promise((r) => setTimeout(r, 400));
    const runs = await (await api('/api/runs')).json();
    assert(runs.length === 0, 'a non-allowed number must not start a run');
    assert(sent.length === 0, 'nothing should be sent to unknown numbers');
  });

  await test('WhatsApp commands: help and status', async () => {
    await webhook(waText('مساعدة'));
    await until(() => texts().some((t) => t.includes('الأوامر')));
    await webhook(waText('حالة'));
    await until(() => texts().some((t) => t.includes('لا توجد مهمة')));
  });

  // open the office connected to the server
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  // classic renderer: quick on software GL (see tests/sanaa.mjs for the Bab Al-Yemen world)
  await page.goto(appUrl(`/?token=${TOKEN}&engine=classic`));
  await page.waitForFunction(() => window.__articodeStore?.get().server.status === 'online', null, { timeout: 15000 });
  await page.evaluate(() => window.__articodeStore.ui({ quality: 'balanced' }));

  await test('office connects to the server and hides the token from the address bar', async () => {
    assert(!page.url().includes('token='), 'token must be removed from the URL');
    assert(await page.getByTestId('server-chips').isVisible(), 'server status chips should be visible');
    assert(await page.getByTestId('wa-chip').isVisible(), 'WhatsApp chip should be visible');
    assert(await page.getByTestId('gh-chip').isVisible(), 'GitHub chip should be visible');
  });

  let runId;
  await test('a task sent on WhatsApp runs for real, updates WhatsApp and plays in the office', async () => {
    sent.length = 0;
    await webhook(waText('اكتبوا منشور إطلاق لخدمتنا الجديدة على لينكدإن مع تصميم وقائمة جهات'));
    await until(() => texts().some((t) => t.includes('استلمت نور أمرك')));
    await until(() => texts().some((t) => t.includes('الخطة: 3 مهام')));
    // the office shows the WhatsApp command and the plan
    await page.waitForFunction(() => window.__articodeStore.get().chat.some((c) => c.channel === 'whatsapp'), null, { timeout: 10000 });
    await ff(25);
    await page.waitForFunction(() => window.__articodeStore.get().tasks.length === 3, null, { timeout: 10000 });
    // approval buttons on WhatsApp
    const btnMsg = await until(() => sent.find((m) => m.type === 'interactive'), 20000);
    const buttons = btnMsg.interactive.action.buttons;
    assert(buttons.length === 2 && buttons[0].reply.title.includes('اعتماد'), 'approval must offer buttons');
    assert(texts().filter((t) => t.includes('أنجز')).length === 3, 'each finished task is reported on WhatsApp');
    await ff(40);
    await page.getByTestId('approval-card').waitFor({ state: 'visible', timeout: 10000 });
    await page.screenshot({ path: path.join(shotsDir, '40-whatsapp-approval.png') });
    // approve from the phone
    await webhook(waButton(buttons[0].reply.id, buttons[0].reply.title));
    await until(() => texts().some((t) => t.includes('🏁')), 20000);
    await until(() => sent.some((m) => m.type === 'document'));
    assert(uploads.length >= 1 && uploads[0].hasFile, 'report file must be uploaded to WhatsApp');
    for (let i = 0; i < 30; i++) {
      await ff(4);
      if ((await page.evaluate(() => window.__articodeStore.get().runState)) === 'finished') break;
    }
    const st = await page.evaluate(() => {
      const s = window.__articodeStore.get();
      return { report: s.report && { title: s.report.title, source: s.report.source, files: s.report.files, runId: s.report.runId }, tasks: s.tasks.map((t) => [t.status, !!t.output?.content]), ap: s.approvals.map((a) => a.status) };
    });
    assert(st.report?.title === 'تقرير منشور الإطلاق' && st.report.source === 'live', 'office should show the real report');
    assert(st.tasks.every(([s, c]) => s === 'done' && c), 'tasks done with full content');
    assert(st.ap[0] === 'approved', 'approval decided on WhatsApp must show in the office');
    assert(st.report.files.length === 4, 'three deliverables + report.md');
    runId = st.report.runId;
    await page.getByTestId('report-modal').waitFor({ state: 'visible' });
    await page.screenshot({ path: path.join(shotsDir, '41-real-report.png') });
    await page.getByTestId('view-full').first().click();
    await page.getByTestId('viewer-content').waitFor({ state: 'visible' });
    assert((await page.getByTestId('viewer-content').innerText()).includes('بند أول'), 'full markdown output should be viewable');
    await page.screenshot({ path: path.join(shotsDir, '42-full-output.png') });
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__articodeStore.ui({ viewer: null, reportOpen: false }));
  });

  await test('deliverables are saved as files and downloadable', async () => {
    const dir = path.join(dataRoot, 'data', 'runs', runId);
    const files = fs.readdirSync(dir).sort();
    assert(files.includes('report.md') && files.filter((f) => /^0\d-\w+\.md$/.test(f)).length === 3, `unexpected files: ${files}`);
    const r = await api(`/api/runs/${runId}/files/report.md`);
    const txt = await r.text();
    assert(r.status === 200 && txt.includes('تقرير منشور الإطلاق') && txt.includes('بند أول'), 'report.md should contain the full outputs');
    assert((await fetch(appUrl(`/api/runs/${runId}/files/report.md`))).status === 401, 'files need the token');
  });

  await test('WhatsApp: "مخرج 2" sends that deliverable as a document', async () => {
    const before = sent.filter((m) => m.type === 'document').length;
    await webhook(waText('مخرج ٢'));
    await until(() => sent.filter((m) => m.type === 'document').length > before);
    const doc = sent.filter((m) => m.type === 'document').at(-1);
    assert(doc.document.filename === '02-hala.txt', `unexpected file ${doc.document.filename}`);
  });

  await test('a task typed in the office runs on the server and can be cancelled from WhatsApp', async () => {
    plannerFor = 'slow';
    await page.evaluate(() => window.__articodeStore.set({ mode: 'live' }));
    await page.getByTestId('chat-input').fill('حلل منافسينا في السوق');
    await page.getByTestId('chat-send').click();
    await until(() => texts().some((t) => t.includes('أمر جديد من لوحة المكتب')));
    await webhook(waText('أمر آخر الآن'));
    await until(() => texts().some((t) => t.includes('نور مشغولة')));
    await webhook(waText('إلغاء'));
    await until(() => texts().some((t) => t.includes('تم إلغاء')));
    await ff(10);
    await page.waitForFunction(() => window.__articodeStore.get().runState === 'finished', null, { timeout: 10000 });
    const runs = await (await api('/api/runs')).json();
    assert(runs[0].status === 'cancelled', 'run should be cancelled');
    plannerFor = 'normal';
  });

  await test('archive lists real runs and replays one in the office without new AI calls', async () => {
    await page.getByTestId('open-archive').click();
    await page.getByTestId('archive-modal').waitFor({ state: 'visible' });
    await page.getByTestId('archive-run').first().waitFor({ state: 'visible', timeout: 5000 });
    await until(async () => (await page.getByTestId('archive-run').count()) >= 2, 5000).catch(() => {
      throw new Error('archive should list the runs');
    });
    await page.screenshot({ path: path.join(shotsDir, '43-archive.png') });
    const calls = aiCalls;
    await page.getByTestId('archive-replay').last().click();
    for (let i = 0; i < 30; i++) {
      await ff(4);
      if ((await page.evaluate(() => window.__articodeStore.get().runState)) === 'finished') break;
    }
    const st = await page.evaluate(() => window.__articodeStore.get().report?.title);
    assert(st === 'تقرير منشور الإطلاق', 'replay should end with the stored report');
    assert(aiCalls === calls, 'replay must not call the AI again');
  });

  await test('GitHub: access rights per agent are exposed and shown in the employee panel', async () => {
    const g = await (await api('/api/github')).json();
    const by = Object.fromEntries(g.team.map((t) => [t.id, t]));
    assert(g.enabled && g.repos[0] === GH_REPO && g.merge === 'approval', 'github info');
    assert(by.omar.can.includes('code') && by.omar.paths.includes('**'), 'engineers can change code');
    assert(by.hala.can.includes('code') && !by.hala.paths.includes('**'), 'designers are limited to design paths');
    assert(!by.sara.can.includes('code') && by.sara.can.includes('comment'), 'sales can comment but not change code');
    assert(!(await fetch(appUrl('/api/github'))).ok, '/api/github needs the token');
    await page.evaluate(() => {
      window.__articodeStore.ui({ reportOpen: false, archiveOpen: false, viewer: null });
      window.__articodeStore.set({ selected: 'omar' });
    });
    await page.getByTestId('agent-tab-role').click();
    await page.getByTestId('agent-github-access').waitFor({ state: 'visible', timeout: 5000 });
    await page.screenshot({ path: path.join(shotsDir, '44-agent-github-access.png') });
    await page.evaluate(() => window.__articodeStore.set({ selected: null }));
  });

  await test('GitHub webhook security: unsigned events and unknown users are ignored', async () => {
    const before = (await (await api('/api/runs')).json()).length;
    assert((await ghWebhook('issues', ghLabeled('ceo-dev'), { sign: false })).status === 401, 'unsigned GitHub webhook must be rejected');
    const r = await ghWebhook('issues', ghLabeled('stranger'));
    assert(r.status === 202 && (await r.text()) === 'user not allowed', 'unknown GitHub users must be ignored');
    const other = await ghWebhook('issues', { ...ghLabeled('ceo-dev'), repository: { full_name: 'evil/repo' } });
    assert((await other.text()) === 'repo not allowed', 'repos outside GITHUB_REPOS are ignored');
    assert((await (await api('/api/runs')).json()).length === before, 'no run may start');
  });

  await test('GitHub: a labeled issue makes the agents work in the repo, open a PR and merge only after approval', async () => {
    plannerFor = 'github';
    sent.length = 0;
    const r = await ghWebhook('issues', ghLabeled('ceo-dev'));
    assert((await r.text()) === 'started', 'labeling the issue should start a run');
    const run = await until(async () => {
      const list = await (await api('/api/runs')).json();
      return list.find((x) => x.source === 'github' && x.status === 'awaiting_approval');
    }, 20000);
    const full = await (await api(`/api/runs/${run.id}`)).json();
    const branch = `articode/omar/${run.id}-t1`;
    // access rights were enforced
    const omarTools = gh.toolReqs.find((t) => t.agent === 'عمر').tools;
    const saraTools = gh.toolReqs.find((t) => t.agent === 'سارة').tools;
    assert(omarTools.includes('commit_changes') && omarTools.includes('open_pull_request') && !omarTools.includes('review_pull_request'), `omar tools: ${omarTools}`);
    assert(!saraTools.includes('commit_changes') && saraTools.includes('comment'), `sara tools: ${saraTools}`);
    assert(gh.toolReqs.find((t) => t.agent === 'عمر' && t.step === 3).last.includes('محمي'), 'writing CI workflows must be refused');
    assert(gh.toolReqs.find((t) => t.agent === 'سارة' && t.step === 1).last.includes('لا تملك صلاحية'), 'sales must not be able to commit');
    // real work on GitHub: own branch, one commit authored by the agent, a PR that closes the issue
    assert(gh.refs.get(branch), `branch ${branch} should be created`);
    assert(!gh.calls.includes('UPDATE-REF main'), 'the default branch must never be written to');
    assert(gh.commits.length === 1 && gh.commits[0].author.name === 'عمر (ArtiCode AI)' && gh.commits[0].message.includes('ArtiCode-Run'), 'one commit authored by Omar');
    assert(gh.pulls.length === 1 && gh.pulls[0].head === branch && gh.pulls[0].base === 'main' && gh.pulls[0].body.includes('Closes #5'), 'PR from the agent branch closing the issue');
    assert(gh.comments.some((c) => c.number === 5 && c.body.includes('articode:agent=sara')), 'sara commented on the issue');
    assert(gh.comments.some((c) => c.body.includes('📋') && c.body.includes('عمر')), 'nour posted the plan on the issue');
    assert(full.approval.title.includes('PR #41') && gh.merges.length === 0, 'merging waits for the CEO');
    assert(full.tasks[0].output.content.includes('ما تم فعلياً على GitHub'), 'the report lists what really happened');
    await until(() => texts().some((t) => t.includes('أمر جديد من GitHub')) && texts().some((t) => t.includes('PR #41'))).catch(() => {
      throw new Error('WhatsApp should get the GitHub milestones');
    });
    // the office shows the agents' real actions
    await ff(30);
    const logs = await page.evaluate(() => window.__articodeStore.get().agents.omar.log.map((l) => l.text).join('\n'));
    assert(logs.includes('commit') && logs.includes('PR #41'), `office should log omar's GitHub actions:\n${logs}`);
    // approve → merged
    assert((await api(`/api/runs/${run.id}/approval`, { method: 'POST', body: JSON.stringify({ decision: 'approved' }) })).ok, 'approve');
    await until(async () => (await (await api(`/api/runs/${run.id}`)).json()).status === 'completed', 20000);
    assert(gh.merges[0] === 41, 'PR merged after approval');
    await until(() => gh.comments.some((c) => c.number === 5 && c.body.includes('🏁') && c.body.includes('pull/41') && c.body.includes('مدموج')));
    await until(() => texts().some((t) => t.includes('تم دمج PR #41'))).catch(() => {
      throw new Error('WhatsApp should be told about the merge');
    });
    const md = await (await api(`/api/runs/${run.id}/files/report.md`)).text();
    assert(md.includes('## على GitHub') && md.includes('pull/41') && md.includes('✅ مدموج'), 'report.md lists the merged PR');
    for (let i = 0; i < 30; i++) {
      await ff(4);
      if ((await page.evaluate(() => window.__articodeStore.get().runState)) === 'finished') break;
    }
    await page.getByTestId('report-prs').waitFor({ state: 'visible', timeout: 10000 });
    assert((await page.getByTestId('report-prs').innerText()).includes('مدموج'), 'office report shows the merged PR');
    await page.screenshot({ path: path.join(shotsDir, '45-github-report.png') });
    await page.evaluate(() => window.__articodeStore.ui({ reportOpen: false }));
    plannerFor = 'normal';
  });

  await test('GitHub: "/omar …" comments give orders; the agents\' own comments never trigger runs', async () => {
    const own = await ghWebhook('issue_comment', ghComment('ceo-dev', '/omar loop <!-- articode:agent=omar run=x -->'));
    assert((await own.text()) === 'own comment', 'agent comments are ignored');
    assert((await (await ghWebhook('issue_comment', ghComment('stranger', '/omar delete everything'))).text()) === 'user not allowed', 'strangers are ignored');
    plannerFor = 'slow';
    const r = await ghWebhook('issue_comment', ghComment('ceo-dev', '/omar أضف اختباراً للمكون'));
    assert((await r.text()) === 'started', 'comment command should start a run');
    const run = (await (await api('/api/runs')).json())[0];
    const full = await (await api(`/api/runs/${run.id}`)).json();
    assert(full.source === 'github' && full.command.startsWith('عمر، أضف اختباراً') && full.github.origin.number === 5, 'run targets omar with the issue context');
    await api(`/api/runs/${run.id}/cancel`, { method: 'POST' });
    await until(() => gh.comments.some((c) => c.body.includes('أُلغيت')));
    await ff(10);
    plannerFor = 'normal';
  });

  await test('no page errors', async () => {
    assert(pageErrors.length === 0, pageErrors.join('\n'));
  });

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed\n`);
  if (failed) console.log('server log:\n' + log);
  await browser.close();
  app.kill();
  mock.close();
  fs.rmSync(dataRoot, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await browser?.close();
  app?.kill();
  mock.close();
  process.exit(1);
});
