// WhatsApp Cloud API (Meta): webhook (verify + signed events) and outgoing messages.
import crypto from 'node:crypto';
import { AGENT_BY_ID } from '../src/data/agents';
import { DEPARTMENTS } from '../src/data/departments';
import { config, maskNumber, whatsappEnabled } from './config';
import { BusyError, type Orchestrator } from './orchestrator';
import { listRuns, readFile } from './storage';
import type { Run, RunEvent } from './types';

const W = config.whatsapp;
const api = (p: string) => `${W.graphUrl.replace(/\/$/, '')}/${W.apiVersion}/${W.phoneNumberId}/${p}`;
const LIMIT = 3900;

export type NotifyError = (msg: string) => void;
let reportError: NotifyError = () => {};
export const onWhatsAppError = (f: NotifyError) => (reportError = f);

async function graph(path: string, body: unknown) {
  const res = await fetch(api(path), {
    method: 'POST',
    headers: { Authorization: `Bearer ${W.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = j?.error?.code;
    let msg = j?.error?.message || `HTTP ${res.status}`;
    if (code === 131047 || /24 hours|re-engagement/i.test(msg))
      msg = 'تعذر الإرسال: مرّت أكثر من 24 ساعة على آخر رسالة منك. أرسل أي رسالة إلى رقم الشركة لتفعيل المحادثة.';
    throw new Error(msg);
  }
  return j;
}

function chunks(text: string) {
  const out: string[] = [];
  let rest = text;
  while (rest.length > LIMIT) {
    let cut = rest.lastIndexOf('\n', LIMIT);
    if (cut < LIMIT * 0.5) cut = LIMIT;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  out.push(rest);
  return out;
}

export async function sendText(to: string, body: string) {
  for (const part of chunks(body)) await graph('messages', { messaging_product: 'whatsapp', to, type: 'text', text: { body: part, preview_url: false } });
}

export async function sendButtons(to: string, body: string, buttons: { id: string; title: string }[]) {
  await graph('messages', {
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body.slice(0, 1020) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });
}

export async function sendDocument(to: string, filename: string, content: string, caption: string) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'text/plain');
  form.append('file', new Blob([content], { type: 'text/plain' }), filename);
  const up = await fetch(api('media'), { method: 'POST', headers: { Authorization: `Bearer ${W.token}` }, body: form });
  const j: any = await up.json().catch(() => ({}));
  if (!up.ok || !j.id) throw new Error(j?.error?.message || `media upload failed (HTTP ${up.status})`);
  await graph('messages', { messaging_product: 'whatsapp', to, type: 'document', document: { id: j.id, filename, caption: caption.slice(0, 1000) } });
}

async function markRead(messageId: string) {
  await graph('messages', { messaging_product: 'whatsapp', status: 'read', message_id: messageId }).catch(() => {});
}

/** Fire-and-forget sender that never breaks a run. */
function safe(p: Promise<unknown>) {
  p.catch((e) => {
    console.warn('[whatsapp]', e.message);
    reportError(String(e.message));
  });
}

// ------------------------------------------------------------------ webhook

export function verifyWebhook(query: URLSearchParams): string | null {
  if (query.get('hub.mode') === 'subscribe' && W.verifyToken && query.get('hub.verify_token') === W.verifyToken) return query.get('hub.challenge') ?? '';
  return null;
}

export function validSignature(raw: Buffer, header: string | undefined) {
  if (!W.appSecret) return true; // documented as strongly recommended
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', W.appSecret).update(raw).digest('hex');
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

const seen = new Set<string>();

interface Incoming {
  id: string;
  from: string;
  text?: string;
  buttonId?: string;
  kind: string;
}

function extract(payload: any): Incoming[] {
  const out: Incoming[] = [];
  for (const e of payload?.entry ?? [])
    for (const c of e?.changes ?? [])
      for (const m of c?.value?.messages ?? []) {
        const it: Incoming = { id: m.id, from: String(m.from ?? ''), kind: m.type };
        if (m.type === 'text') it.text = m.text?.body;
        else if (m.type === 'interactive') {
          it.buttonId = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id;
          it.text = m.interactive?.button_reply?.title;
        } else if (m.type === 'button') {
          it.buttonId = m.button?.payload;
          it.text = m.button?.text;
        }
        out.push(it);
      }
  return out;
}

const HELP = `👋 أهلاً بك في *ArtiCode AI Company*
أرسل أي مهمة نصياً وستوزعها نور على الفريق وتصلك التحديثات هنا.

الأوامر:
• *حالة* — تقدم المهمة الحالية
• *تقرير* — آخر تقرير نهائي مع الملف
• *مخرج 2* — ملف مخرج المهمة رقم 2 من آخر تقرير
• *موافق* / *رفض* — الرد على طلب موافقة
• *إلغاء* — إيقاف المهمة الحالية
• *مساعدة* — هذه القائمة`;

const norm = (s: string) =>
  s
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة(?=\s|$)/g, 'ه')
    .replace(/[.!؟?]+$/g, (m) => (s.trim() === m ? m : ''))
    .toLowerCase();

export async function handleWebhook(payload: any, orch: Orchestrator) {
  for (const e of payload?.entry ?? [])
    for (const c of e?.changes ?? [])
      for (const s of c?.value?.statuses ?? [])
        if (s?.status === 'failed') console.warn(`[whatsapp] تعذر تسليم رسالة إلى ${maskNumber(String(s.recipient_id ?? ''))}: ${s.errors?.[0]?.code ?? ''} ${s.errors?.[0]?.title ?? s.errors?.[0]?.message ?? ''}`);
  for (const m of extract(payload)) {
    if (!m.id || seen.has(m.id)) continue;
    seen.add(m.id);
    if (seen.size > 2000) seen.delete(seen.values().next().value as string);
    console.log(`[whatsapp] ← رسالة (${m.kind}) من ${maskNumber(m.from)}${m.text ? `: ${m.text.slice(0, 40)}` : ''}`);
    if (!W.allowed.includes(m.from)) {
      console.warn(`[whatsapp] رسالة من رقم غير مسموح (${m.from}). أضفه إلى WHATSAPP_ALLOWED_NUMBERS في ملف .env إن كان رقمك.`);
      continue;
    }
    safe(markRead(m.id));
    await handleMessage(m, orch).catch((e) => safe(sendText(m.from, `⚠️ ${e.message}`)));
  }
}

async function handleMessage(m: Incoming, orch: Orchestrator) {
  const to = m.from;
  // approval buttons: ap:<runId>:<approvalId>:<approved|rejected>
  if (m.buttonId?.startsWith('ap:')) {
    const [, runId, , decision] = m.buttonId.split(':');
    const ok = orch.resolveApproval(runId, decision === 'approved' ? 'approved' : 'rejected', 'whatsapp');
    if (!ok) await sendText(to, 'هذا الطلب لم يعد بانتظار الموافقة.');
    return;
  }
  if (!m.text) {
    await sendText(to, 'أرسل المهمة نصياً من فضلك ✍️ (الرسائل الصوتية والصور غير مدعومة حالياً).');
    return;
  }
  const t = norm(m.text);
  const run = orch.active;
  if (['مساعده', 'help', 'start', '؟', '?', 'الاوامر'].includes(t)) return sendText(to, HELP);
  if (['حاله', 'status', 'الحاله'].includes(t)) return sendText(to, run ? statusText(run) : '✅ لا توجد مهمة قيد التنفيذ الآن. أرسل مهمة جديدة متى شئت.');
  if (['الغاء', 'cancel', 'stop', 'ايقاف'].includes(t)) {
    const c = orch.cancel();
    return sendText(to, c ? '🛑 تم إلغاء المهمة الحالية.' : 'لا توجد مهمة لإلغائها.');
  }
  if (['موافق', 'اعتماد', 'اعتمد', 'approve', 'نعم', 'رفض', 'reject', 'لا'].includes(t)) {
    if (!run?.approval || run.approval.status !== 'pending') return sendText(to, 'لا يوجد طلب موافقة معلّق حالياً.');
    const approve = ['موافق', 'اعتماد', 'اعتمد', 'approve', 'نعم'].includes(t);
    orch.resolveApproval(run.id, approve ? 'approved' : 'rejected', 'whatsapp');
    return;
  }
  if (['تقرير', 'التقرير', 'report'].includes(t)) {
    const last = listRuns().find((r) => r.status === 'completed');
    if (!last) return sendText(to, 'لا يوجد تقرير مكتمل بعد.');
    return sendFinal(to, last);
  }
  const fm = t.match(/^(?:مخرج|ملف|output)\s*(\d+)$/);
  if (fm) {
    const last = listRuns().find((r) => r.status === 'completed');
    const task = last?.tasks[Number(fm[1]) - 1];
    if (!last || !task?.file) return sendText(to, 'لم أجد هذا المخرج. أرسل *تقرير* لرؤية قائمة المهام.');
    const content = readFile(last.id, task.file) ?? '';
    return sendDocument(to, task.file.replace(/\.md$/, '.txt'), content, `📎 ${task.output?.title ?? task.title} — ${AGENT_BY_ID[task.assignee].name}`);
  }
  // otherwise: a new real task
  try {
    orch.start(m.text, 'whatsapp', to);
  } catch (e) {
    if (e instanceof BusyError) return sendText(to, `⏳ نور مشغولة بمهمة حالية:\n«${run?.command.slice(0, 120)}»\nأرسل *حالة* للتقدم أو *إلغاء* لإيقافها.`);
    throw e;
  }
}

function statusText(run: Run) {
  const done = run.tasks.filter((t) => t.status === 'done').length;
  const lines = run.tasks.map((t, i) => `${t.status === 'done' ? '✅' : t.status === 'in_progress' ? '⏳' : t.status === 'failed' ? '⚠️' : '▫️'} ${i + 1}. ${t.title} — ${AGENT_BY_ID[t.assignee].name}`);
  const st = { planning: 'تحليل الأمر', running: 'التنفيذ', awaiting_approval: 'بانتظار موافقتك', summarizing: 'كتابة التقرير', completed: 'مكتملة', failed: 'متعثرة', cancelled: 'ملغاة' }[run.status];
  return `📊 *${st}* — ${done}/${run.tasks.length} مهام\n«${run.command.slice(0, 120)}»\n\n${lines.join('\n') || '…'}`;
}

function prLines(run: Run) {
  const prs = run.github?.pullRequests ?? [];
  if (!prs.length) return '';
  const st = (s: string) => (s === 'merged' ? '✅ مدموج' : s === 'merge_failed' ? '⚠️ تعذر الدمج' : '🟡 مفتوح');
  return `*على GitHub:*\n${prs.map((p) => `• #${p.number} ${p.title} — ${st(p.state)}\n  ${p.url}`).join('\n')}\n`;
}

async function sendFinal(to: string, run: Run) {
  const r = run.report!;
  const tasks = run.tasks.map((t, i) => `${i + 1}. ${t.output?.title ?? t.title} — ${AGENT_BY_ID[t.assignee].name}${t.status === 'failed' ? ' ⚠️' : ''}`);
  await sendText(
    to,
    [`🏁 *${r.title}*`, '', r.summary, '', prLines(run), r.highlights.length ? `*أبرز النقاط:*\n${r.highlights.map((h) => `• ${h}`).join('\n')}` : '', '', `*المخرجات:*\n${tasks.join('\n')}`, '', r.nextSteps.length ? `*الخطوات التالية:*\n${r.nextSteps.map((n, i) => `${i + 1}. ${n}`).join('\n')}` : '', '', '📎 التقرير الكامل في الملف المرفق. أرسل *مخرج 1* لاستلام مخرج مهمة محددة.']
      .filter((x, i, a) => !(x === '' && a[i - 1] === ''))
      .join('\n'),
  );
  const content = readFile(run.id, 'report.md');
  if (content) await sendDocument(to, `ArtiCode-${run.id}.txt`, content, '📎 التقرير الكامل مع كل المخرجات');
}

// ------------------------------------------------------------------ milestone notifications

export function attachNotifications(orch: Orchestrator) {
  if (!whatsappEnabled()) return;
  orch.on((ev: RunEvent, run: Run) => {
    const to = run.from || W.notify;
    if (!to) return;
    const n = run.tasks.length;
    switch (ev.type) {
      case 'run.started':
        safe(
          sendText(
            to,
            run.source === 'whatsapp'
              ? `📥 استلمت نور أمرك وتحلله الآن…\n«${run.command.slice(0, 200)}»`
              : run.source === 'github' && run.github?.origin
                ? `📥 أمر جديد من GitHub (${run.github.origin.repo}#${run.github.origin.number} — ${run.github.origin.by}):\n«${run.github.origin.title.slice(0, 200)}»\n${run.github.origin.url}`
                : `📥 أمر جديد من لوحة المكتب الافتراضي:\n«${run.command.slice(0, 200)}»`,
          ),
        );
        break;
      case 'run.planned': {
        const list = run.tasks.map((t, i) => `${i + 1}. ${t.title} — ${AGENT_BY_ID[t.assignee].name} (${DEPARTMENTS[t.dept].short})`).join('\n');
        safe(sendText(to, `📋 ${run.plan?.reply ?? ''}\n\n*الخطة: ${n} ${n === 1 ? 'مهمة' : 'مهام'}*\n${list}`));
        break;
      }
      case 'task.done': {
        const t = run.tasks.find((x) => x.id === ev.taskId)!;
        const k = run.tasks.filter((x) => x.status === 'done').length;
        const pr = t.github?.pullRequest;
        safe(sendText(to, `✅ (${k}/${n}) *${AGENT_BY_ID[t.assignee].name}* أنجز: ${t.output?.title ?? t.title}\n${t.output?.summary ?? ''}${pr ? `\n🔀 PR #${pr.number}: ${pr.url}` : ''}`));
        break;
      }
      case 'github.merged': {
        const pr = ev.pr as { number: number; title: string; url: string; state: string; error?: string };
        safe(sendText(to, pr.state === 'merged' ? `🎉 تم دمج PR #${pr.number} في الفرع الرئيسي: ${pr.title}\n${pr.url}` : `⚠️ تعذر دمج PR #${pr.number}: ${pr.error ?? ''}\nادمجه يدوياً: ${pr.url}`));
        break;
      }
      case 'task.failed': {
        const t = run.tasks.find((x) => x.id === ev.taskId)!;
        safe(sendText(to, `⚠️ تعذر إكمال «${t.title}» (${AGENT_BY_ID[t.assignee].name}): ${String(ev.error).slice(0, 300)}`));
        break;
      }
      case 'approval.requested': {
        const a = run.approval!;
        safe(
          sendButtons(to, `🔔 *طلب موافقة*\n${a.title}\n\n${a.details}`, [
            { id: `ap:${run.id}:${a.id}:approved`, title: 'اعتماد ✅' },
            { id: `ap:${run.id}:${a.id}:rejected`, title: 'رفض ✋' },
          ]),
        );
        break;
      }
      case 'approval.resolved':
        safe(sendText(to, `${ev.status === 'approved' ? '✅ تم الاعتماد' : '✋ تم الرفض'}${ev.via === 'web' ? ' من لوحة المكتب' : ''}: ${run.approval?.title}`));
        break;
      case 'run.completed':
        safe(sendFinal(to, run));
        break;
      case 'run.failed':
        safe(sendText(to, `❌ توقفت المهمة: ${run.error}`));
        break;
    }
  });
}

export function whatsappInfo() {
  return { enabled: whatsappEnabled(), number: W.notify ? maskNumber(W.notify) : '', allowed: W.allowed.length, signed: !!W.appSecret };
}
