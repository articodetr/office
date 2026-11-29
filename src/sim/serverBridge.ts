// Connects the virtual office to the ArtiCode server: real runs (from the web chat or WhatsApp)
// arrive as server events and are turned into beats so the office acts them out live.
import { AGENT_BY_ID, managerOf } from '../data/agents';
import type { DeptId } from '../data/departments';
import type { Beat, TaskDef } from './director';
import { cap, ea, phase, think, wait } from './scenarios/helpers';
import { aiLabel, saveServer, store, uid } from './store';
import type { Channel, Deliverable, Report } from './types';
import type { OfficeEngine } from '../engine/engine';

interface ServerTask {
  id: string;
  title: string;
  brief: string;
  assignee: string;
  dept: DeptId;
  after: string[];
  repo?: string;
  output?: { title: string; summary: string; bullets: string[]; content: string };
  file?: string;
}
export interface RunSummary {
  id: string;
  command: string;
  source: Channel;
  status: string;
  createdAt: number;
  updatedAt: number;
  title: string | null;
  tasks: number;
  done: number;
  files: string[];
  prs?: number;
  origin?: { repo: string; number: number; url: string } | null;
}
type Ev = { type: string; runId?: string; seq?: number; [k: string]: any };

let engine: OfficeEngine | null = null;
let es: EventSource | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;

// ------------------------------------------------------------------ connection

function base() {
  const u = store.get().server.url.trim().replace(/\/$/, '');
  return u;
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const { token } = store.get().server;
  const res = await fetch(base() + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`);
  return j as T;
}

export function fileUrl(runId: string, name: string) {
  return `${base()}/api/runs/${runId}/files/${name}?token=${encodeURIComponent(store.get().server.token)}`;
}

async function probe(url: string) {
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch(url.replace(/\/$/, '') + '/api/health', { signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json();
    return j?.service === 'articode' ? j : null;
  } catch {
    return null;
  }
}

export async function connectServer(e?: OfficeEngine) {
  if (e) engine = e;
  es?.close();
  es = null;
  const s = store.get().server;
  // same origin first (npm start serves the office), then the default port when using the esbuild dev server
  const candidates = s.url ? [s.url] : ['', ...(location.port === '5173' ? ['http://localhost:8787'] : [])];
  let found: { url: string; info: any } | null = null;
  for (const c of candidates) {
    const info = await probe(c || location.origin);
    if (info) {
      found = { url: c, info };
      break;
    }
  }
  if (!found) {
    store.set((st) => ({ server: { ...st.server, status: 'offline' } }));
    return false;
  }
  const { info } = found;
  store.set((st) => ({ server: { ...st.server, url: found!.url, openai: !!info.openai, model: info.model ?? '', provider: info.provider ?? 'OpenAI', whatsapp: info.whatsapp ?? st.server.whatsapp } }));
  try {
    await api('/api/session');
  } catch {
    store.set((st) => ({ server: { ...st.server, status: 'unauthorized' } }));
    return false;
  }
  store.set((st) => ({ server: { ...st.server, status: 'online' } }));
  saveServer(store.get().server);
  if (info.github?.enabled) loadGitHub().catch(() => {});
  openEvents();
  return true;
}

function openEvents() {
  const { token } = store.get().server;
  es = new EventSource(`${base()}/api/events?token=${encodeURIComponent(token)}`);
  es.onmessage = (m) => {
    try {
      onEvent(JSON.parse(m.data));
    } catch (err) {
      console.error(err);
    }
  };
  es.onerror = () => {
    if (es?.readyState === EventSource.CLOSED) {
      store.set((st) => ({ server: { ...st.server, status: 'offline' } }));
      if (retry) clearTimeout(retry);
      retry = setTimeout(() => connectServer(), 4000);
    }
  };
  es.onopen = () => store.set((st) => ({ server: { ...st.server, status: 'online' } }));
}

export const serverReady = () => store.get().server.status === 'online';

/** GitHub connection + each agent's access rights (shown in the employee panel). */
async function loadGitHub() {
  const g = await api<{ enabled: boolean; login: string; repos: string[]; merge: 'approval' | 'never'; team: { id: string; summary: string }[] }>('/api/github');
  store.set((st) => ({
    server: { ...st.server, github: { enabled: g.enabled, login: g.login, repos: g.repos, merge: g.merge, team: Object.fromEntries(g.team.map((t) => [t.id, t.summary])) } },
  }));
}

// ------------------------------------------------------------------ actions

export async function startServerRun(command: string) {
  return api<RunSummary>('/api/runs', { method: 'POST', body: JSON.stringify({ command }) });
}
export async function decideServerApproval(runId: string, decision: 'approved' | 'rejected') {
  return api(`/api/runs/${runId}/approval`, { method: 'POST', body: JSON.stringify({ decision }) });
}
export async function cancelServerRun(runId: string) {
  return api(`/api/runs/${runId}/cancel`, { method: 'POST' });
}
export async function listServerRuns() {
  return api<RunSummary[]>('/api/runs');
}

/** Replay a stored run in the office (no new API calls) — handy for recording a real run again. */
export async function replayRun(runId: string) {
  const run = await api<any>(`/api/runs/${runId}`);
  startVisual({ id: run.id, command: run.command, source: run.source }, true);
  for (const ev of run.events as Ev[]) if (ev.type !== 'run.started') route(ev);
}

// ------------------------------------------------------------------ event → office

let visual: Visual | null = null;

function onEvent(ev: Ev) {
  if (ev.type === 'hello') {
    if (ev.active && (!visual || visual.runId !== ev.active.run.id)) {
      startVisual(ev.active.run, false);
      for (const e of ev.active.events as Ev[]) if (e.type !== 'run.started') route(e);
    }
    return;
  }
  if (ev.type === 'notify.error') {
    store.set((s) => ({ chat: [...s.chat, { id: uid('c'), role: 'system', text: `واتساب: ${ev.error}`, t: s.simTime, source: 'live' }] }));
    return;
  }
  if (ev.type === 'run.started') {
    startVisual(ev.run, false);
    return;
  }
  route(ev);
}

function route(ev: Ev) {
  // only feed the run that the office is currently showing (a demo may have replaced it)
  if (!visual || ev.runId !== visual.runId || store.get().server.runId !== visual.runId) return;
  visual.push(ev);
}

function startVisual(run: { id: string; command: string; source: Channel; origin?: { repo: string; number: number } | null }, replay: boolean) {
  if (!engine) return;
  const e = engine;
  e.director.stop();
  store.resetSim(true);
  e.world.reset();
  const ch: Channel = run.source === 'whatsapp' || run.source === 'github' ? run.source : 'web';
  store.set((s) => ({
    mode: 'live',
    server: { ...s.server, runId: run.id },
    chat: [
      ...s.chat,
      ...(replay ? [{ id: uid('c'), role: 'system' as const, text: 'إعادة عرض مهمة حقيقية محفوظة (بدون استدعاء جديد للذكاء الاصطناعي).', t: 0, source: 'live' as const }] : []),
      { id: uid('c'), role: 'ceo' as const, text: run.command, t: 0, source: 'live' as const, channel: ch },
    ],
  }));
  visual = new Visual(run.id, run.command, ch);
  e.director.load(visual.initialBeats(), 'live', null, ch === 'whatsapp' ? 'مهمة حقيقية — من واتساب' : ch === 'github' ? 'مهمة حقيقية — من GitHub' : 'مهمة حقيقية');
  e.director.approvalHook = (id) => visual?.decided.get(id);
  e.director.onAutoApprove = (id) => {
    const rid = store.get().server.runId;
    if (rid) decideServerApproval(rid, 'approved').catch(() => {});
    void id;
  };
}

class Visual {
  private queue: Ev[] = [];
  private waiter: ((e: Ev) => void) | null = null;
  private deferred = new Map<string, { p: Promise<Deliverable>; res: (d: Deliverable) => void; rej: (e: Error) => void }>();
  private tasks = new Map<string, ServerTask>();
  private prs = new Map<string, { label: string; url: string; state?: 'open' | 'merged' | 'merge_failed'; agentId?: string }>();
  decided = new Map<string, 'approved' | 'rejected'>();

  constructor(
    public runId: string,
    private command: string,
    private channel: Channel,
  ) {}

  private def(id: string) {
    let d = this.deferred.get(id);
    if (!d) {
      let res!: (d: Deliverable) => void, rej!: (e: Error) => void;
      const p = new Promise<Deliverable>((a, b) => ((res = a), (rej = b)));
      p.catch(() => {});
      d = { p, res, rej };
      this.deferred.set(id, d);
    }
    return d;
  }

  /** Events that must act immediately (they unblock beats already waiting). */
  push(ev: Ev) {
    if (ev.type === 'task.done') {
      const pr = ev.github?.pullRequest;
      if (pr) this.prs.set(`${pr.repo}#${pr.number}`, { label: `${pr.repo}#${pr.number} — ${pr.title}`, url: pr.url, state: pr.state, agentId: pr.agent });
      const o = ev.output;
      this.def(ev.taskId).res({ title: o.title, summary: o.summary, bullets: o.bullets, content: o.content, file: ev.file });
      return;
    }
    if (ev.type === 'task.failed') {
      this.def(ev.taskId).rej(new Error(ev.error));
      return;
    }
    if (ev.type === 'approval.resolved') {
      this.decided.set(ev.approvalId, ev.status);
      const ap = store.get().approvals.find((a) => a.id === ev.approvalId);
      if (ap && ap.status === 'pending') engine?.director.resolveApproval(ev.approvalId, ev.status);
      if (ev.via === 'whatsapp')
        store.set((s) => ({ chat: [...s.chat, { id: uid('c'), role: 'system', text: `📱 تم الرد على طلب الموافقة من واتساب: ${ev.status === 'approved' ? 'اعتماد' : 'رفض'}`, t: s.simTime, source: 'live' }] }));
      return;
    }
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(ev);
    } else this.queue.push(ev);
  }

  private next(): Promise<Ev> {
    const e = this.queue.shift();
    if (e) return Promise.resolve(e);
    return new Promise((res) => (this.waiter = res));
  }

  private pump(): Beat {
    return { t: 'call', quiet: true, label: 'server', run: async () => this.beatsFor(await this.next()) };
  }

  initialBeats(): Beat[] {
    const wa = this.channel === 'whatsapp';
    const gh = this.channel === 'github';
    return [
      cap(wa ? '📱 أمر جديد من واتساب' : gh ? '🐙 مهمة جديدة من GitHub' : 'مهمة حقيقية', wa ? 'المدير التنفيذي أرسل المهمة من هاتفه' : gh ? 'Issue في مستودع الشركة' : `تحليل وتنفيذ فعلي عبر ${aiLabel(store.get())}`),
      phase('استلام الأمر'),
      { t: 'handoff', from: 'ceo', to: 'nour', text: this.command.length > 60 ? this.command.slice(0, 60) + '…' : this.command },
      ea(wa ? 'وصلني أمرك عبر واتساب 📱 أحلله الآن وسأرسل لك التحديثات هناك.' : gh ? 'وصلت مهمة من GitHub 🐙 أحللها الآن وسأرد في الـ Issue.' : 'استلمت الأمر 🔗 أحلله الآن…'),
      think('nour', 'أحلل الأمر وأخطط المهام…', 2),
      { t: 'status', who: 'nour', status: 'thinking' },
      this.pump(),
    ];
  }

  private beatsFor(ev: Ev): Beat[] {
    const more = (bs: Beat[]) => [...bs, this.pump()];
    switch (ev.type) {
      case 'run.planned': {
        const tasks = ev.tasks as ServerTask[];
        tasks.forEach((t) => this.tasks.set(t.id, t));
        const defs: TaskDef[] = tasks.map((t) => ({ id: t.id, title: t.title, assignee: t.assignee, dept: t.dept, detail: t.brief }));
        const depts = [...new Set(defs.map((d) => d.dept))];
        return more([
          { t: 'status', who: 'nour', status: 'idle' },
          phase('تقسيم المهام'),
          cap('نور قسّمت الأمر', `${defs.length} ${defs.length === 1 ? 'مهمة' : 'مهام'} على ${depts.length} ${depts.length === 1 ? 'إدارة' : 'إدارات'}`),
          { t: 'plan', tasks: defs },
          ea(`${ev.reply}\n\n📋 ${ev.summary}`),
          phase('التنفيذ'),
          { t: 'brief', from: 'nour', to: depts.map((d) => managerOf(d).id), text: ev.summary || 'موجز المهام' },
        ]);
      }
      case 'task.started': {
        const t = this.tasks.get(ev.taskId);
        if (!t) return more([]);
        const mgr = managerOf(t.dept).id;
        const d = this.def(t.id);
        return more([
          { t: 'assign', task: t.id, from: mgr === t.assignee ? 'nour' : mgr, note: t.brief || t.title },
          { t: 'work', task: t.id, dur: 12, live: () => d.p },
        ]);
      }
      case 'task.activity': {
        engine?.director.activity(ev.agent, ev.text, ev.kind === 'denied');
        return more([]);
      }
      case 'github.merged': {
        const pr = ev.pr;
        const key = `${pr.repo}#${pr.number}`;
        const cur = this.prs.get(key);
        if (cur) cur.state = pr.state;
        return more([pr.state === 'merged' ? { t: 'fx', kind: 'confetti' } : wait(0.1), ea(pr.state === 'merged' ? `🎉 تم دمج PR #${pr.number} في الفرع الرئيسي.` : `⚠️ تعذر دمج PR #${pr.number}: ${pr.error ?? ''}`)]);
      }
      case 'approval.requested': {
        const a = ev.approval;
        return more([phase('طلب الموافقة'), cap('قرار يحتاج موافقتك', 'من لوحة المكتب أو من واتساب'), { t: 'approval', id: a.id, title: a.title, details: a.details, by: 'nour', walk: true }]);
      }
      case 'run.summarizing':
        return more([phase('التقرير النهائي'), think('nour', 'أكتب التقرير النهائي…', 2), { t: 'status', who: 'nour', status: 'thinking' }]);
      case 'run.completed': {
        const r = ev.report;
        const build = (): Report => ({
          title: r.title,
          summary: r.summary,
          highlights: r.highlights,
          nextSteps: r.nextSteps,
          scenarioId: null,
          source: 'live',
          runId: this.runId,
          files: ev.files,
          links: [...this.prs.values()],
          sections: store
            .get()
            .tasks.filter((t) => t.output)
            .map((t) => ({ title: t.output!.title, agentId: t.assignee, dept: t.dept, body: t.output!.summary, bullets: t.output!.bullets, content: t.output!.content, file: t.output!.file })),
          stats: { tasks: 0, agents: 0, messages: 0, seconds: 0, approvals: 0 },
        });
        return [
          { t: 'status', who: 'nour', status: 'idle' },
          wait(0.4),
          { t: 'fx', kind: 'celebrate' },
          ea(this.channel === 'whatsapp' ? 'اكتمل التنفيذ ✅ أرسلت التقرير والملفات إلى واتساب.' : this.channel === 'github' ? 'اكتمل التنفيذ ✅ كتبت التقرير في الـ Issue على GitHub.' : 'اكتمل التنفيذ ✅ التقرير النهائي جاهز.'),
          { t: 'report', build },
        ];
      }
      case 'run.failed':
        return [{ t: 'status', who: 'nour', status: 'idle' }, ea(`❌ توقفت المهمة: ${ev.error}`), { t: 'end', text: 'توقف بسبب خطأ' }];
      case 'run.cancelled':
        return [{ t: 'status', who: 'nour', status: 'idle' }, ea('🛑 تم إلغاء المهمة.'), { t: 'end', text: 'أُلغيت المهمة' }];
      default:
        return more([]);
    }
  }
}

export function agentLabel(id: string) {
  return AGENT_BY_ID[id]?.name ?? id;
}
