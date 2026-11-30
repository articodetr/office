// Runs a scenario as a sequence of "beats". Work beats run in parallel; join beats wait.
// Everything advances in simulation time so pause / speed control are exact.
import { AGENT_BY_ID, type AgentStatus } from '../data/agents';
import { DEPARTMENTS, type DeptId } from '../data/departments';
import type { World } from '../engine/world';
import { store, uid } from './store';
import type { Approval, Deliverable, Mode, Report, Task } from './types';

export interface TaskDef {
  id: string;
  title: string;
  dept: DeptId;
  assignee: string;
  detail?: string;
  output?: Deliverable;
}

export type Beat =
  | { t: 'caption'; text: string; sub?: string }
  | { t: 'phase'; text: string }
  | { t: 'ceoType'; text: string }
  | { t: 'ea'; text: string }
  | { t: 'say'; who: string; to?: string; text: string; dur?: number; kind?: 'say' | 'think'; log?: boolean }
  | { t: 'status'; who: string | string[]; status: AgentStatus }
  | { t: 'walk'; who: string[]; to: 'meeting' | 'home' | 'ceo' | { near: string }; wait?: boolean; stagger?: number }
  | { t: 'plan'; tasks: TaskDef[]; by?: string }
  | { t: 'assign'; task: string; from: string; note?: string; wait?: boolean }
  | { t: 'brief'; from: string; to: string[]; text?: string }
  | { t: 'work'; task: string; dur: number; wait?: boolean; live?: () => Promise<Deliverable> }
  | { t: 'handoff'; from: string; to: string; text: string; wait?: boolean }
  | { t: 'join'; tasks: string[] }
  | { t: 'approval'; title: string; details: string; by: string; walk?: boolean; id?: string }
  | { t: 'report'; build: () => Report }
  | { t: 'wait'; dur: number }
  | { t: 'fx'; kind: 'alert-on' | 'alert-off' | 'celebrate' | 'fireworks' | 'coins' | 'confetti'; who?: string }
  | { t: 'focus'; who: string }
  | { t: 'call'; run: () => Promise<Beat[] | void>; label?: string; quiet?: boolean }
  | { t: 'end'; text?: string };

interface RunningWork {
  task: string;
  dur: number;
  elapsed: number;
  live?: { done: boolean; result?: Deliverable; error?: string };
}

interface Active {
  beat: Beat;
  elapsed: number;
  finished: boolean;
  data?: any;
}

export class Director {
  private beats: Beat[] = [];
  private idx = 0;
  private active: Active | null = null;
  private works = new Map<string, RunningWork>();
  private timers: { at: number; fn: () => void }[] = [];
  private focusSeq = 0;
  private lastProgress = new Map<string, number>();
  private gen = 0;
  mode: Mode = 'demo';
  /** Lets an external source (the server) pre-decide an approval that opened late. */
  approvalHook: ((id: string) => 'approved' | 'rejected' | undefined) | null = null;
  /** When set (server runs), auto-approval is forwarded instead of resolved locally. */
  onAutoApprove: ((id: string) => void) | null = null;

  constructor(private world: World) {}

  get running() {
    return store.get().runState === 'running';
  }

  load(beats: Beat[], mode: Mode, scenarioId: string | null, title: string) {
    this.gen++;
    this.beats = beats;
    this.idx = 0;
    this.active = null;
    this.works.clear();
    this.timers = [];
    this.lastProgress.clear();
    this.mode = mode;
    this.approvalHook = null;
    this.onAutoApprove = null;
    store.set({ runState: 'running', scenarioId, scenarioTitle: title, simTime: 0, mode });
  }

  /** Insert beats right after the current one (used by Live AI mode). */
  insert(beats: Beat[]) {
    this.beats.splice(this.idx, 0, ...beats);
  }

  stop() {
    this.gen++;
    this.beats = [];
    this.idx = 0;
    this.active = null;
    this.works.clear();
    this.timers = [];
  }

  // ---------------------------------------------------------------- helpers
  private now() {
    return store.get().simTime;
  }
  private focus(agentId: string) {
    store.set({ focus: { agentId, seq: ++this.focusSeq } });
  }
  /** A real action reported by the server (e.g. a commit on GitHub): log it and show a short bubble. */
  activity(agentId: string, text: string, alert = false) {
    if (!store.get().agents[agentId]) return;
    this.log(agentId, text, alert ? 'alert' : 'info');
    this.bubble(agentId, text.length > 46 ? text.slice(0, 45) + '…' : text, 2.2, alert ? 'alert' : 'say');
  }
  private log(agentId: string, text: string, kind: 'task' | 'done' | 'msg' | 'info' | 'alert' = 'info') {
    const t = this.now();
    store.agent(agentId, (a) => ({ log: [...a.log, { t, text, kind }].slice(-60) }));
  }
  private setStatus(id: string, status: AgentStatus) {
    store.agent(id, { status });
  }
  private bubble(id: string, text: string, dur: number, kind: 'say' | 'think' | 'done' | 'alert' = 'say') {
    store.agent(id, { bubble: { text, until: this.now() + dur, kind } });
  }
  private message(from: string, to: string, text: string, kind: 'handoff' | 'say' | 'system' | 'approval' | 'report' = 'say') {
    const m = { id: uid('msg'), from, to, text, t: this.now(), kind, source: this.mode };
    store.set((s) => ({ messages: [...s.messages, m].slice(-200) }));
  }
  private task(id: string) {
    return store.get().tasks.find((t) => t.id === id);
  }
  private patchTask(id: string, patch: Partial<Task>) {
    store.set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  }
  private after(sec: number, fn: () => void) {
    this.timers.push({ at: this.now() + sec, fn });
  }

  resolveApproval(id: string, decision: 'approved' | 'rejected') {
    const a = store.get().approvals.find((x) => x.id === id);
    if (!a || a.status !== 'pending') return;
    store.set((s) => ({ approvals: s.approvals.map((x) => (x.id === id ? { ...x, status: decision } : x)) }));
    const ok = decision === 'approved';
    store.set((s) => ({
      chat: [
        ...s.chat,
        { id: uid('c'), role: 'ceo', text: ok ? `✅ أعتمد: ${a.title}` : `✋ لا أعتمد حالياً: ${a.title}`, t: this.now(), source: this.mode },
      ],
    }));
    this.message('ceo', a.requestedBy, ok ? `تم اعتماد: ${a.title}` : `تم رفض: ${a.title}`, 'approval');
    this.log('ceo', ok ? `اعتمد «${a.title}»` : `رفض «${a.title}»`, ok ? 'done' : 'alert');
    this.log(a.requestedBy, ok ? `حصلت على الموافقة: ${a.title}` : `تم رفض الطلب: ${a.title}`, ok ? 'done' : 'alert');
    this.setStatus('ceo', 'idle');
    this.bubble(a.requestedBy, ok ? 'تم الاعتماد، نكمل التنفيذ 👍' : 'مفهوم، سأوقف هذا البند وأقترح بديلاً', 2.6);
  }

  // ---------------------------------------------------------------- main tick
  tick(dt: number) {
    const s = store.get();
    if (s.runState === 'paused' || dt <= 0) return;
    // sim time keeps flowing after a run ends so bubbles expire and walk-backs finish
    const simTime = s.simTime + dt;
    store.set({ simTime });

    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= simTime);
      if (due.length) {
        this.timers = this.timers.filter((t) => t.at > simTime);
        due.forEach((t) => t.fn());
      }
    }
    if (s.runState !== 'running') return;

    // running work
    for (const w of this.works.values()) {
      w.elapsed += dt;
      let p: number;
      if (w.live) {
        p = w.live.done ? 1 : 0.92 * (1 - Math.exp(-w.elapsed / 9));
      } else p = Math.min(1, w.elapsed / w.dur);
      const q = Math.floor(p * 100);
      if (q !== this.lastProgress.get(w.task)) {
        this.lastProgress.set(w.task, q);
        const task = this.task(w.task);
        this.patchTask(w.task, { progress: p });
        if (task) store.agent(task.assignee, { activity: p });
      }
      if (p >= 1) this.completeWork(w);
    }

    // beats
    let guard = 0;
    while (guard++ < 40) {
      if (!this.active) {
        if (this.idx >= this.beats.length) {
          if (this.works.size === 0 && s.runState === 'running' && this.beats.length) {
            // nothing left
          }
          break;
        }
        const beat = this.beats[this.idx++];
        this.active = { beat, elapsed: 0, finished: false };
        this.start(this.active);
      }
      const a = this.active;
      a.elapsed += guard === 1 ? dt : 0;
      this.update(a);
      if (a.finished) this.active = null;
      else break;
    }
  }

  private completeWork(w: RunningWork) {
    this.works.delete(w.task);
    const task = this.task(w.task);
    if (!task) return;
    const output = w.live?.result ?? task.output;
    const failed = !!w.live?.error;
    this.patchTask(task.id, {
      status: failed ? 'blocked' : 'done',
      progress: 1,
      doneAt: this.now(),
      output: failed ? undefined : output,
      error: w.live?.error,
    });
    const a = AGENT_BY_ID[task.assignee];
    store.agent(task.assignee, { status: failed ? 'idle' : 'done', activity: 1, taskId: null });
    this.log(task.assignee, failed ? `تعذر إكمال: ${task.title}` : `أنجز: ${task.title}`, failed ? 'alert' : 'done');
    this.bubble(task.assignee, failed ? '⚠️ تعذر الإكمال' : `✓ ${task.title}`, 2.4, failed ? 'alert' : 'done');
    if (!failed) {
      const anchor = this.world.anchor(task.assignee, 0.1);
      this.world.effects.burst(anchor, DEPARTMENTS[a.dept].color, 26, 2.6);
      this.world.effects.ring(anchor[0], anchor[2], '#34d399', 2.2, 0.9);
      this.world.celebrate(task.assignee, 1.3);
    }
    this.message(task.assignee, task.assignedBy, failed ? `لم أتمكن من إكمال «${task.title}»: ${w.live?.error}` : `أنجزت «${task.title}» وأرسلت النتيجة.`, 'report');
    this.focus(task.assignee);
    this.after(2.6, () => {
      const cur = store.get().agents[task.assignee];
      if (cur && cur.status === 'done') store.agent(task.assignee, { status: 'idle' });
    });
  }

  private start(a: Active) {
    const b = a.beat;
    const gen = this.gen;
    switch (b.t) {
      case 'caption':
        store.set((s) => ({ caption: { text: b.text, sub: b.sub, id: (s.caption?.id ?? 0) + 1 } }));
        a.finished = true;
        break;
      case 'phase':
        store.set({ phase: b.text });
        a.finished = true;
        break;
      case 'ceoType':
        store.set({ typing: '' });
        this.setStatus('ceo', 'talking');
        this.focus('ceo');
        a.data = { len: b.text.length };
        break;
      case 'ea':
        store.set({ eaTyping: true });
        a.data = { delay: 0.9 + Math.min(1.4, b.text.length / 90) };
        break;
      case 'say': {
        const dur = b.dur ?? Math.min(3.8, Math.max(2.0, b.text.length / 13));
        a.data = { dur, prev: store.get().agents[b.who]?.status };
        this.bubble(b.who, b.text, dur + 0.4, b.kind ?? 'say');
        const prev = store.get().agents[b.who]?.status;
        if (prev !== 'working' && prev !== 'meeting' && prev !== 'walking' && b.kind !== 'think') this.setStatus(b.who, 'talking');
        if (b.kind === 'think') this.setStatus(b.who, 'thinking');
        if (b.to) this.message(b.who, b.to, b.text, 'say');
        if (b.log !== false) this.log(b.who, b.text, 'msg');
        this.focus(b.who);
        break;
      }
      case 'status':
        for (const id of Array.isArray(b.who) ? b.who : [b.who]) this.setStatus(id, b.status);
        a.finished = true;
        break;
      case 'walk': {
        let pending = b.who.length;
        a.data = { pending };
        b.who.forEach((id, i) => {
          const go = () => {
            if (gen !== this.gen) return;
            this.setStatus(id, 'walking');
            this.world.walkTo(id, b.to, () => {
              if (gen !== this.gen) return;
              this.setStatus(id, b.to === 'meeting' ? 'meeting' : b.to === 'ceo' ? 'waiting' : typeof b.to === 'object' ? 'talking' : 'idle');
              a.data.pending--;
            });
          };
          if (b.stagger && i > 0) this.after(b.stagger * i, go);
          else go();
        });
        if (b.who[0]) this.focus(b.who[0]);
        if (b.wait === false) a.finished = true;
        void pending;
        break;
      }
      case 'plan': {
        const by = b.by ?? 'nour';
        this.setStatus(by, 'thinking');
        this.bubble(by, 'أقسّم الأمر إلى مهام…', 1.2 + b.tasks.length * 0.35, 'think');
        this.focus(by);
        a.data = { i: 0, next: 0.5, by };
        break;
      }
      case 'brief': {
        // fan-out: one orb from `from` to each target
        this.setStatus(b.from, 'talking');
        this.world.give(b.from, 1.1);
        b.to.forEach((id, i) => {
          this.after(i * 0.25, () => {
            if (gen !== this.gen) return;
            this.world.effects.orb(() => this.world.chest(b.from), () => this.world.anchor(id, -0.2), DEPARTMENTS[AGENT_BY_ID[id].dept].color, 1.1);
          });
        });
        if (b.text) this.message(b.from, b.to.join(','), b.text, 'handoff');
        a.data = { dur: 1.2 + b.to.length * 0.25 };
        break;
      }
      case 'assign': {
        const task = this.task(b.task);
        if (!task) {
          a.finished = true;
          break;
        }
        const color = DEPARTMENTS[task.dept].color;
        this.patchTask(task.id, { assignedBy: b.from });
        this.setStatus(b.from, store.get().agents[b.from]?.status === 'working' ? 'working' : 'talking');
        this.focus(task.assignee);
        a.data = { arrived: false };
        this.world.give(b.from);
        this.world.effects.orb(
          () => this.world.chest(b.from),
          () => this.world.anchor(task.assignee, -0.15),
          color,
          1.15,
          () => {
            if (gen !== this.gen) return;
            a.data.arrived = true;
            this.patchTask(task.id, { status: 'assigned' });
            store.agent(task.assignee, { status: 'thinking', taskId: task.id });
            this.log(task.assignee, `استلم مهمة: ${task.title}`, 'task');
            this.log(b.from, `أسند «${task.title}» إلى ${AGENT_BY_ID[task.assignee].name}`, 'task');
            this.message(b.from, task.assignee, b.note ?? `مهمتك: ${task.title}`, 'handoff');
            const prev = store.get().agents[b.from]?.status;
            if (prev === 'talking') this.setStatus(b.from, 'reviewing');
          },
        );
        if (b.wait === false) a.finished = true;
        break;
      }
      case 'work': {
        const task = this.task(b.task);
        if (!task) {
          a.finished = true;
          break;
        }
        const w: RunningWork = { task: task.id, dur: b.dur, elapsed: 0 };
        if (b.live) {
          w.live = { done: false };
          b.live().then(
            (r) => {
              if (gen !== this.gen) return;
              w.live!.result = r;
              w.live!.done = true;
            },
            (e) => {
              if (gen !== this.gen) return;
              w.live!.error = String(e?.message ?? e);
              w.live!.done = true;
            },
          );
        }
        this.works.set(task.id, w);
        this.patchTask(task.id, { status: 'in_progress', startedAt: this.now() });
        store.agent(task.assignee, { status: 'working', taskId: task.id, activity: 0 });
        this.log(task.assignee, `بدأ العمل على: ${task.title}`, 'task');
        this.focus(task.assignee);
        if (!b.wait) a.finished = true;
        break;
      }
      case 'handoff': {
        const from = AGENT_BY_ID[b.from];
        this.world.give(b.from);
        this.world.effects.orb(() => this.world.chest(b.from), () => this.world.anchor(b.to, -0.15), DEPARTMENTS[from.dept].color, 1.0);
        this.message(b.from, b.to, b.text, 'handoff');
        this.log(b.from, `سلّم إلى ${AGENT_BY_ID[b.to].name}: ${b.text}`, 'msg');
        this.log(b.to, `استلم من ${from.name}: ${b.text}`, 'msg');
        this.bubble(b.from, b.text, 2.6);
        this.focus(b.from);
        a.data = { dur: b.wait === false ? 0 : 1.6 };
        break;
      }
      case 'join':
        break;
      case 'approval': {
        a.data = { stage: b.walk ? 'walking' : 'pending', approvalId: null as string | null, autoAt: 0 };
        if (b.walk) {
          this.setStatus(b.by, 'walking');
          this.focus(b.by);
          this.world.walkTo(b.by, 'ceo', () => {
            if (gen !== this.gen) return;
            a.data.stage = 'pending';
            this.openApproval(a, b);
          });
        } else this.openApproval(a, b);
        break;
      }
      case 'report': {
        const report = b.build();
        report.stats = {
          tasks: store.get().tasks.length,
          agents: new Set(store.get().tasks.map((t) => t.assignee)).size,
          messages: store.get().messages.length,
          seconds: Math.round(this.now()),
          approvals: store.get().approvals.length,
        };
        store.set((s) => ({ report, runState: 'finished', phase: 'اكتمل التنفيذ', ui: { ...s.ui, reportOpen: true } }));
        this.setStatus('nour', 'done');
        this.world.celebrate('nour', 2);
        this.focus('nour');
        a.finished = true;
        break;
      }
      case 'wait':
        break;
      case 'fx':
        this.fx(b.kind, b.who);
        a.finished = true;
        break;
      case 'focus':
        this.focus(b.who);
        a.finished = true;
        break;
      case 'end':
        store.set({ runState: 'finished', phase: b.text ?? 'انتهى التنفيذ' });
        a.finished = true;
        break;
      case 'call':
        a.data = { done: false };
        if (!b.quiet) store.set({ liveBusy: true });
        b.run().then(
          (more) => {
            if (gen !== this.gen) return;
            if (more && more.length) this.insert(more);
            a.data.done = true;
            if (!b.quiet) store.set({ liveBusy: false });
          },
          (e) => {
            if (gen !== this.gen) return;
            store.set({ liveBusy: false, error: String(e?.message ?? e) });
            store.set((s) => ({
              chat: [...s.chat, { id: uid('c'), role: 'system', text: `تعذر الاتصال بـ OpenAI: ${String(e?.message ?? e)}`, t: this.now(), source: 'live' }],
              runState: 'finished',
              phase: 'توقف بسبب خطأ',
            }));
            this.setStatus('nour', 'idle');
            this.beats = [];
            a.data.done = true;
          },
        );
        break;
    }
  }

  private openApproval(a: Active, b: Extract<Beat, { t: 'approval' }>) {
    const ap: Approval = { id: b.id ?? uid('ap'), title: b.title, details: b.details, requestedBy: b.by, status: 'pending', createdAt: this.now(), source: this.mode };
    a.data.approvalId = ap.id;
    a.data.autoAt = this.now() + 4;
    store.set((s) => ({
      approvals: [...s.approvals, ap],
      chat: [...s.chat, { id: uid('c'), role: 'ea', text: `🔔 طلب موافقة: ${b.title}\n${b.details}`, t: this.now(), source: this.mode }],
    }));
    this.setStatus(b.by, 'waiting');
    this.setStatus('ceo', 'reviewing');
    this.bubble(b.by, `أحتاج موافقتك: ${b.title}`, 3.5);
    this.message(b.by, 'ceo', `طلب موافقة: ${b.title}`, 'approval');
    this.log(b.by, `رفع طلب موافقة: ${b.title}`, 'alert');
    this.focus('ceo');
    const pre = this.approvalHook?.(ap.id);
    if (pre) this.after(0.8, () => this.resolveApproval(ap.id, pre));
  }

  private update(a: Active) {
    const b = a.beat;
    switch (b.t) {
      case 'ceoType': {
        const n = Math.min(b.text.length, Math.floor(a.elapsed * 26));
        if (store.get().typing.length !== n) store.set({ typing: b.text.slice(0, n) });
        if (a.elapsed > b.text.length / 26 + 0.7) {
          store.set((s) => ({ typing: '', chat: [...s.chat, { id: uid('c'), role: 'ceo', text: b.text, t: this.now(), source: this.mode }] }));
          this.message('ceo', 'nour', b.text, 'say');
          this.log('ceo', `أرسل أمراً: ${b.text}`, 'msg');
          this.log('nour', `استلمت أمراً من المدير التنفيذي`, 'msg');
          this.setStatus('ceo', 'idle');
          this.world.effects.orb(() => this.world.chest('ceo'), () => this.world.anchor('nour', -0.15), '#fbbf24', 1.2, undefined, true);
          a.finished = true;
        }
        break;
      }
      case 'ea':
        if (a.elapsed >= a.data.delay) {
          store.set((s) => ({ eaTyping: false, chat: [...s.chat, { id: uid('c'), role: 'ea', text: b.text, t: this.now(), source: this.mode }] }));
          a.finished = true;
        }
        break;
      case 'say':
        if (a.elapsed >= a.data.dur) {
          const cur = store.get().agents[b.who]?.status;
          if (cur === 'talking' || cur === 'thinking') this.setStatus(b.who, a.data.prev === 'talking' || a.data.prev === 'thinking' ? 'idle' : a.data.prev ?? 'idle');
          a.finished = true;
        }
        break;
      case 'walk':
        if (a.data.pending <= 0) a.finished = true;
        break;
      case 'plan': {
        if (a.elapsed >= a.data.next && a.data.i < b.tasks.length) {
          const d = b.tasks[a.data.i++];
          a.data.next = a.elapsed + 0.38;
          const task: Task = { id: d.id, title: d.title, detail: d.detail, dept: d.dept, assignee: d.assignee, assignedBy: a.data.by, status: 'planned', progress: 0, output: d.output, createdAt: this.now(), source: this.mode };
          store.set((s) => ({ tasks: [...s.tasks, task] }));
          this.log(a.data.by, `أضافت مهمة: ${d.title}`, 'task');
        }
        if (a.data.i >= b.tasks.length && a.elapsed >= a.data.next + 0.3) {
          this.setStatus(a.data.by, 'idle');
          a.finished = true;
        }
        break;
      }
      case 'brief':
        if (a.elapsed >= a.data.dur) {
          const cur = store.get().agents[b.from]?.status;
          if (cur === 'talking') this.setStatus(b.from, 'reviewing');
          a.finished = true;
        }
        break;
      case 'assign':
        if (a.data.arrived) a.finished = true;
        break;
      case 'handoff':
        if (a.elapsed >= a.data.dur) a.finished = true;
        break;
      case 'join': {
        const all = b.tasks.every((id) => {
          const t = this.task(id);
          return !t || t.status === 'done' || t.status === 'blocked';
        });
        if (all) a.finished = true;
        break;
      }
      case 'approval': {
        if (a.data.stage !== 'pending' || !a.data.approvalId) break;
        const ap = store.get().approvals.find((x) => x.id === a.data.approvalId);
        if (ap && ap.status === 'pending' && store.get().ui.autoApprove && this.now() >= a.data.autoAt) {
          if (this.onAutoApprove) this.onAutoApprove(ap.id);
          else this.resolveApproval(ap.id, 'approved');
          a.data.autoAt = Infinity;
        }
        if (ap && ap.status !== 'pending') {
          a.finished = true;
          if (b.walk) {
            const gen = this.gen;
            this.after(1.2, () => {
              if (gen !== this.gen) return;
              this.setStatus(b.by, 'walking');
              this.world.walkTo(b.by, 'home', () => gen === this.gen && this.setStatus(b.by, 'idle'));
            });
          } else this.setStatus(b.by, 'idle');
        }
        break;
      }
      case 'wait':
        if (a.elapsed >= b.dur) a.finished = true;
        break;
      case 'call':
        if (a.data.done) a.finished = true;
        break;
      default:
        a.finished = true;
    }
  }

  fx(kind: Extract<Beat, { t: 'fx' }>['kind'], who?: string) {
    const E = this.world.effects;
    switch (kind) {
      case 'alert-on':
        store.set({ alert: true });
        break;
      case 'alert-off':
        store.set({ alert: false });
        E.ring(DEPARTMENTS.engineering.center[0], DEPARTMENTS.engineering.center[1], '#34d399', 4.5, 1.4);
        break;
      case 'celebrate':
        for (const id of Object.keys(store.get().agents)) if (id !== 'ceo') this.world.celebrate(id, 2.2);
        break;
      case 'fireworks':
        for (let i = 0; i < 6; i++)
          this.after(i * 0.45, () => E.firework([-6 + Math.random() * 14, 5.5 + Math.random() * 2, -4 + Math.random() * 8]));
        break;
      case 'coins': {
        const p = who ? this.world.anchor(who, 0.2) : ([1, 1.6, 6.9] as [number, number, number]);
        E.coins(p);
        break;
      }
      case 'confetti':
        E.confettiShower(-1, 0, 11, 160);
        break;
    }
  }
}
