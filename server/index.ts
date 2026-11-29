// ArtiCode server: serves the virtual office, runs real tasks and connects WhatsApp. No npm dependencies.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { accessTable, describeAccess } from './access';
import { config, githubEnabled, whatsappEnabled } from './config';
import { attachGitHubNotifications, checkGitHub, githubInfo, handleGitHubEvent, validGitHubSignature } from './githubHooks';
import { BusyError, Orchestrator } from './orchestrator';
import { listRuns, loadRun, readFile, recoverInterrupted } from './storage';
import type { Run, RunEvent } from './types';
import { attachNotifications, handleWebhook, onWhatsAppError, validSignature, verifyWebhook, whatsappInfo } from './whatsapp';

recoverInterrupted();
const orch = new Orchestrator();
attachNotifications(orch);
attachGitHubNotifications(orch);

// ------------------------------------------------------------------ SSE
const clients = new Set<http.ServerResponse>();
function broadcast(data: unknown) {
  const msg = `data: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
}
orch.on((ev: RunEvent, run: Run) => broadcast(ev.type === 'run.started' ? { ...ev, run: summary(run) } : ev));
onWhatsAppError((error) => broadcast({ type: 'notify.error', channel: 'whatsapp', error }));
setInterval(() => {
  for (const c of clients) c.write(': ping\n\n');
}, 20000).unref();

function summary(r: Run) {
  return {
    id: r.id,
    command: r.command,
    source: r.source,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    title: r.report?.title ?? null,
    tasks: r.tasks.length,
    done: r.tasks.filter((t) => t.status === 'done').length,
    files: r.files,
    prs: r.github?.pullRequests.length ?? 0,
    origin: r.github?.origin ? { repo: r.github.origin.repo, number: r.github.origin.number, url: r.github.origin.url } : null,
  };
}

// ------------------------------------------------------------------ helpers
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const isStr = typeof body === 'string';
  res.writeHead(status, { 'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', ...headers });
  res.end(isStr ? body : JSON.stringify(body));
}

function readBody(req: http.IncomingMessage, limit = 1_000_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('payload too large'));
        req.destroy();
      } else parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

function authorized(req: http.IncomingMessage, url: URL) {
  const h = req.headers.authorization ?? '';
  const given = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token') ?? '';
  const a = Buffer.from(given), b = Buffer.from(config.token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function serveStatic(res: http.ServerResponse, pathname: string) {
  const base = config.webDir;
  let file = path.join(base, decodeURIComponent(pathname));
  if (!file.startsWith(base)) return send(res, 403, 'forbidden');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(base, 'index.html');
  if (!fs.existsSync(file)) return send(res, 404, 'لم يُبنَ المشروع بعد. شغّل: npm run build');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

// ------------------------------------------------------------------ routes
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  try {
    // WhatsApp webhook (public; protected by Meta signature + allow-list)
    if (p === '/webhook/whatsapp') {
      if (req.method === 'GET') {
        const challenge = verifyWebhook(url.searchParams);
        return challenge !== null ? send(res, 200, challenge) : send(res, 403, 'verification failed');
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        if (!validSignature(raw, req.headers['x-hub-signature-256'] as string | undefined)) {
          console.warn('[webhook] رُفض طلب واتساب: توقيع X-Hub-Signature-256 غير مطابق لـ WHATSAPP_APP_SECRET');
          return send(res, 401, 'bad signature');
        }
        send(res, 200, 'EVENT_RECEIVED');
        if (whatsappEnabled()) handleWebhook(JSON.parse(raw.toString('utf8') || '{}'), orch).catch((e) => console.error('[webhook]', e));
        return;
      }
    }

    // GitHub webhook (public; protected by the webhook secret + GITHUB_ALLOWED_USERS)
    if (p === '/webhook/github' && req.method === 'POST') {
      if (!githubEnabled()) return send(res, 404, 'github not configured');
      const raw = await readBody(req, 5_000_000);
      if (!validGitHubSignature(raw, req.headers['x-hub-signature-256'] as string | undefined))
        return send(res, 401, config.github.webhookSecret ? 'bad signature' : 'set GITHUB_WEBHOOK_SECRET first');
      const event = String(req.headers['x-github-event'] ?? '');
      const delivery = String(req.headers['x-github-delivery'] ?? '');
      const payload = JSON.parse(raw.toString('utf8') || '{}');
      const result = await handleGitHubEvent(event, delivery, payload, orch).catch((e) => {
        console.error('[github webhook]', e);
        return 'error';
      });
      return send(res, 202, result);
    }

    if (p.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') return send(res, 204, '');
      if (p === '/api/health')
        return send(res, 200, {
          ok: true,
          service: 'articode',
          openai: !!config.openai.apiKey,
          model: config.openai.model,
          provider: config.openai.provider,
          whatsapp: whatsappInfo(),
          github: { enabled: githubInfo().enabled, login: githubInfo().login, repos: githubInfo().repos.length },
          active: orch.active?.id ?? null,
        });
      if (!authorized(req, url)) return send(res, 401, { error: 'unauthorized' });

      if (p === '/api/session') return send(res, 200, { ok: true });
      if (p === '/api/github') return send(res, 200, { ...githubInfo(), team: accessTable().map((a) => ({ ...a, summary: describeAccess(a.id) })) });

      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write(`data: ${JSON.stringify({ type: 'hello', active: orch.active ? { run: summary(orch.active), events: orch.active.events } : null })}\n\n`);
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }

      if (p === '/api/runs' && req.method === 'GET') return send(res, 200, listRuns().map(summary));
      if (p === '/api/runs' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
        const command = String(body.command ?? '').trim();
        if (!command) return send(res, 400, { error: 'اكتب الأمر أولاً' });
        try {
          const run = orch.start(command, 'web');
          return send(res, 201, summary(run));
        } catch (e) {
          return send(res, e instanceof BusyError ? 409 : 400, { error: (e as Error).message });
        }
      }

      const m = p.match(/^\/api\/runs\/([\w-]+)(?:\/(approval|cancel|files\/([\w.-]+)))?$/);
      if (m) {
        const run = loadRun(m[1]);
        if (!run) return send(res, 404, { error: 'not found' });
        if (!m[2] && req.method === 'GET') return send(res, 200, run);
        if (m[2] === 'approval' && req.method === 'POST') {
          const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
          const ok = orch.resolveApproval(run.id, body.decision === 'rejected' ? 'rejected' : 'approved', 'web');
          return send(res, ok ? 200 : 409, { ok });
        }
        if (m[2] === 'cancel' && req.method === 'POST') {
          if (orch.active?.id !== run.id) return send(res, 409, { error: 'not running' });
          orch.cancel();
          return send(res, 200, { ok: true });
        }
        if (m[3] && req.method === 'GET') {
          const content = readFile(run.id, m[3]);
          if (content === null) return send(res, 404, { error: 'not found' });
          return send(res, 200, content, {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `attachment; filename="${run.id}-${m[3]}"`,
          });
        }
      }
      return send(res, 404, { error: 'not found' });
    }

    if (req.method === 'GET') return serveStatic(res, p);
    send(res, 405, 'method not allowed');
  } catch (e) {
    console.error('[http]', e);
    if (!res.headersSent) send(res, 500, { error: String((e as Error).message ?? e) });
  }
});

server.listen(config.port, config.host, async () => {
  const local = `http://localhost:${config.port}`;
  const wa = whatsappInfo();
  const ghLogin = await checkGitHub();
  const gh = githubInfo();
  const pub = config.publicUrl ? config.publicUrl.replace(/\/$/, '') : '<رابطك العام>';
  console.log(`
  ArtiCode AI Company — server
  ➜ المكتب الافتراضي:  ${local}/?token=${config.token}
  ➜ الذكاء الاصطناعي:  ${config.openai.apiKey ? `✓ ${config.openai.provider} (${config.openai.model})` : '✗ أضف DEEPSEEK_API_KEY أو OPENAI_API_KEY إلى .env'}
  ➜ واتساب:            ${wa.enabled ? `✓ إشعارات إلى ${wa.number || '—'}${wa.signed ? '' : ' (تحذير: WHATSAPP_APP_SECRET غير مضبوط)'}` : '✗ غير مفعّل (انظر docs/WHATSAPP.md)'}
  ➜ Webhook واتساب:    ${pub}/webhook/whatsapp
  ➜ GitHub:            ${gh.enabled ? `✓ ${ghLogin ? `@${ghLogin}` : '(تعذر التحقق من الرمز)'} — ${gh.repos.join('، ')} — الدمج: ${gh.merge === 'approval' ? 'بموافقتك' : 'يدوي'}` : '✗ غير مفعّل (انظر docs/GITHUB.md)'}
  ➜ Webhook GitHub:    ${gh.enabled ? (gh.webhook ? `${pub}/webhook/github` : 'أضف GITHUB_WEBHOOK_SECRET لتلقي الأوامر من Issues') : '—'}
  ➜ البيانات:          ${config.dataDir}
`);
  if (wa.enabled && !wa.allowed) console.warn('  ⚠️  WHATSAPP_ALLOWED_NUMBERS فارغ: لن يُقبل أي أمر من واتساب حتى تضيف رقمك.\n');
  if (gh.enabled && gh.webhook && !gh.allowed) console.warn('  ⚠️  GITHUB_ALLOWED_USERS فارغ: لن يُقبل أي أمر من GitHub حتى تضيف اسم حسابك.\n');
  if (gh.accessError) console.warn(`  ⚠️  ${gh.accessError}\n`);
});

export { server, orch };
