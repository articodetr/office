// Executes real runs: plan → workers (respecting dependencies, limited parallelism) → approval → final report.
import crypto from 'node:crypto';
import { AGENT_BY_ID } from '../src/data/agents';
import { DEPARTMENTS } from '../src/data/departments';
import { planCommand, runWorker, summarizeRun, type AIConfig } from '../src/shared/ai';
import { accessTable, describeAccess, reposOf } from './access';
import { runRepoWorker } from './agentWorker';
import { config, githubEnabled } from './config';
import * as GH from './github';
import { loadRun, saveRun, writeFile } from './storage';
import type { Channel, GitHubOrigin, PullRequestRef, Run, RunEvent, RunTask } from './types';

type Listener = (ev: RunEvent, run: Run) => void;

export class BusyError extends Error {}

const ai = (): AIConfig => ({ ...config.openai });

/** Extra planner instructions when GitHub is connected: which repos exist and who may do what. */
function githubContext() {
  if (!githubEnabled()) return '';
  const team = accessTable()
    .map((a) => `- ${a.id} (${a.name}): ${describeAccess(a.id)}`)
    .join('\n');
  return `

مستودعات GitHub المتصلة (يعمل فيها الفريق فعلياً: قراءة الكود وتعديله عبر Pull Requests):
${config.github.repos.map((r) => `- ${r}`).join('\n')}
صلاحيات الفريق على GitHub:
${team}
قواعد GitHub:
- إذا تطلبت المهمة العمل على كود أو ملفات أو Issues في مستودع فأضف إليها "repo":"owner/repo" من القائمة أعلاه، وأسندها لموظف يملك الصلاحية المناسبة (التعديل يحتاج «تعديل الكود» ضمن المسارات المسموحة له).
- المهام التي لا تحتاج مستودعاً تبقى بدون repo.
- لا تضع approval لدمج الكود، فالنظام يطلب موافقة الدمج تلقائياً عند فتح Pull Request.
شكل المهمة في هذه الحالة: {"title":"","assignee":"","brief":"","after":[],"repo":"owner/repo"}`;
}

function resolveRepo(r: string | undefined) {
  if (!githubEnabled() || !r) return undefined;
  const repos = config.github.repos;
  const clean = r.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').trim().toLowerCase();
  const hit = repos.find((x) => x.toLowerCase() === clean) ?? repos.find((x) => x.split('/')[1].toLowerCase() === clean);
  return hit ?? (repos.length === 1 ? repos[0] : undefined);
}

export class Orchestrator {
  active: Run | null = null;
  private listeners = new Set<Listener>();
  private abort: AbortController | null = null;
  private approvalWaiters = new Map<string, (d: 'approved' | 'rejected', via: Channel) => void>();

  on(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit(run: Run, type: RunEvent['type'], payload: Record<string, unknown> = {}) {
    const ev: RunEvent = { seq: run.events.length + 1, t: Date.now(), runId: run.id, type, ...payload };
    run.events.push(ev);
    run.updatedAt = ev.t;
    saveRun(run);
    for (const l of this.listeners) {
      try {
        l(ev, run);
      } catch (e) {
        console.error('[listener]', e);
      }
    }
  }

  start(command: string, source: Channel, from?: string, origin?: GitHubOrigin): Run {
    if (this.active) throw new BusyError('هناك مهمة قيد التنفيذ حالياً');
    if (!config.openai.apiKey) throw new Error('لم يُضبط مفتاح الذكاء الاصطناعي في ملف .env (DEEPSEEK_API_KEY أو OPENAI_API_KEY)');
    const now = Date.now();
    const id = `${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const run: Run = { id, command: command.trim(), source, from, status: 'planning', createdAt: now, updatedAt: now, tasks: [], files: [], events: [] };
    if (githubEnabled() || origin) run.github = { origin, pullRequests: [] };
    this.active = run;
    this.abort = new AbortController();
    this.emit(run, 'run.started', { command: run.command, source, from: from ? 'whatsapp' : undefined, origin: origin ? { repo: origin.repo, number: origin.number, url: origin.url, title: origin.title } : undefined });
    this.execute(run, this.abort.signal).catch((e) => this.fail(run, e));
    return run;
  }

  cancel(): Run | null {
    const run = this.active;
    if (!run) return null;
    this.abort?.abort();
    for (const w of this.approvalWaiters.values()) w('rejected', 'web');
    run.status = 'cancelled';
    this.emit(run, 'run.cancelled');
    this.active = null;
    return run;
  }

  resolveApproval(runId: string, decision: 'approved' | 'rejected', via: Channel) {
    const run = this.active?.id === runId ? this.active : loadRun(runId);
    if (!run?.approval || run.approval.status !== 'pending') return false;
    const w = this.approvalWaiters.get(run.approval.id);
    if (!w) return false;
    w(decision, via);
    return true;
  }

  private fail(run: Run, e: unknown) {
    if (run.status === 'cancelled') return;
    run.status = 'failed';
    run.error = String((e as Error)?.message ?? e);
    this.emit(run, 'run.failed', { error: run.error });
    if (this.active === run) this.active = null;
  }

  private async execute(run: Run, signal: AbortSignal) {
    // 1) plan
    const plan = await planCommand(ai(), run.command, signal, githubContext());
    if (signal.aborted) return;
    run.plan = { reply: plan.reply, summary: plan.summary };
    run.tasks = plan.tasks.map((t, i) => ({
      id: `t${i + 1}`,
      title: t.title,
      brief: t.brief,
      assignee: t.assignee,
      dept: AGENT_BY_ID[t.assignee].dept,
      after: t.after.map((d) => `t${d + 1}`),
      repo: resolveRepo(t.repo),
      status: 'planned' as const,
    }));
    for (const t of run.tasks) if (!t.repo) delete t.repo;
    // a run started from a GitHub issue is about that repository, even if the planner forgot to say so
    const origin = run.github?.origin;
    if (origin && !run.tasks.some((t) => t.repo)) for (const t of run.tasks) if (reposOf(t.assignee).includes(origin.repo)) t.repo = origin.repo;
    run.status = 'running';
    this.emit(run, 'run.planned', {
      reply: plan.reply,
      summary: plan.summary,
      tasks: run.tasks.map(({ id, title, brief, assignee, dept, after, repo }) => ({ id, title, brief, assignee, dept, after, repo })),
    });

    // 2) execute tasks respecting dependencies
    await new Promise<void>((resolve) => {
      let running = 0;
      const byId = new Map(run.tasks.map((t) => [t.id, t]));
      const finished = (t: RunTask) => t.status === 'done' || t.status === 'failed';
      const pump = () => {
        if (signal.aborted) return resolve();
        if (run.tasks.every(finished)) return resolve();
        for (const t of run.tasks) {
          if (running >= config.concurrency) break;
          if (t.status !== 'planned') continue;
          if (!t.after.every((d) => finished(byId.get(d)!))) continue;
          running++;
          this.runTask(run, t, signal).finally(() => {
            running--;
            pump();
          });
        }
      };
      pump();
    });
    if (signal.aborted) return;

    // 3) approval: the planner's decision and/or merging the pull requests the agents opened
    const prs = run.github?.pullRequests ?? [];
    const mergeAsk = prs.length > 0 && config.github.merge === 'approval';
    const approval = mergeAsk ? mergeApproval(prs, plan.approval) : plan.approval;
    if (approval) {
      run.status = 'awaiting_approval';
      run.approval = { id: `ap-${crypto.randomBytes(3).toString('hex')}`, ...approval, status: 'pending' };
      const decision = new Promise<{ d: 'approved' | 'rejected'; via: Channel }>((res) => this.approvalWaiters.set(run.approval!.id, (d, via) => res({ d, via })));
      this.emit(run, 'approval.requested', { approval: run.approval });
      const { d, via } = await decision;
      this.approvalWaiters.delete(run.approval.id);
      if (signal.aborted) return;
      run.approval.status = d;
      run.approval.via = via;
      this.emit(run, 'approval.resolved', { approvalId: run.approval.id, status: d, via });
      if (mergeAsk && d === 'approved') await this.merge(run, prs);
      if (signal.aborted) return;
    }

    // 4) final report
    run.status = 'summarizing';
    this.emit(run, 'run.summarizing');
    const report = await summarizeRun(
      ai(),
      run.command,
      run.tasks.map((t) => ({ title: t.title + prNote(t.github?.pullRequest), agent: AGENT_BY_ID[t.assignee].name, output: t.output })),
      run.approval ? { title: run.approval.title, approved: run.approval.status === 'approved' } : null,
      signal,
    );
    if (signal.aborted) return;
    run.report = report;
    writeFile(run.id, 'report.md', reportMarkdown(run));
    run.files = [...run.tasks.filter((t) => t.file).map((t) => t.file!), 'report.md'];
    run.status = 'completed';
    this.emit(run, 'run.completed', { report, files: run.files });
    this.active = null;
  }

  private async runTask(run: Run, t: RunTask, signal: AbortSignal) {
    t.status = 'in_progress';
    t.startedAt = Date.now();
    this.emit(run, 'task.started', { taskId: t.id });
    try {
      const deps = t.after.map((d) => run.tasks.find((x) => x.id === d)?.output).filter(Boolean) as { title: string; summary: string; content: string }[];
      const inRepo = !!t.repo && githubEnabled() && reposOf(t.assignee).includes(t.repo);
      if (t.repo && !inRepo) this.emit(run, 'task.activity', { taskId: t.id, agent: t.assignee, kind: 'denied', text: `🚫 لا يملك صلاحية الوصول إلى ${t.repo}، فسيقدم المهمة كمخرج مكتوب` });
      let out;
      if (inRepo) {
        const r = await runRepoWorker({ ...ai(), model: config.github.model }, run, t, deps, signal, (a) => {
          if (!signal.aborted) this.emit(run, 'task.activity', { taskId: t.id, agent: t.assignee, ...a });
        });
        out = r.output;
        t.github = r.github;
        if (r.github.pullRequest) run.github?.pullRequests.push(r.github.pullRequest);
      } else out = await runWorker(ai(), t.assignee, run.command, { title: t.title, brief: t.brief }, deps, signal);
      if (signal.aborted) return;
      const idx = run.tasks.indexOf(t) + 1;
      t.file = `${String(idx).padStart(2, '0')}-${t.assignee}.md`;
      writeFile(run.id, t.file, taskMarkdown(run, t, out));
      t.output = out;
      t.status = 'done';
      t.doneAt = Date.now();
      this.emit(run, 'task.done', { taskId: t.id, output: out, file: t.file, github: t.github ? githubBrief(t) : undefined });
    } catch (e) {
      if (signal.aborted) return;
      t.status = 'failed';
      t.error = String((e as Error)?.message ?? e);
      t.doneAt = Date.now();
      this.emit(run, 'task.failed', { taskId: t.id, error: t.error });
    }
  }

  /** Merges the approved pull requests: the only way anything reaches a default branch. */
  private async merge(run: Run, prs: PullRequestRef[]) {
    for (const pr of prs) {
      try {
        const r = await GH.mergePullRequest(pr.repo, pr.number, pr.title);
        pr.state = r?.merged === false ? 'merge_failed' : 'merged';
        if (pr.state === 'merge_failed') pr.error = r?.message || 'رفض GitHub الدمج';
      } catch (e) {
        pr.state = 'merge_failed';
        pr.error = String((e as Error).message ?? e);
      }
      this.emit(run, 'github.merged', { pr: { ...pr } });
    }
  }
}

function mergeApproval(prs: PullRequestRef[], planned: { title: string; details: string } | null) {
  const list = prs.map((p) => `• #${p.number} ${p.title} — ${AGENT_BY_ID[p.agent].name} (${p.repo})\n  ${p.url}`).join('\n');
  const what = prs.length === 1 ? `دمج PR #${prs[0].number}` : `دمج ${prs.length} طلبات دمج`;
  if (planned) return { title: `${planned.title} + ${what}`, details: `${planned.details}\n\nوعند الاعتماد يُدمج في الفرع الرئيسي:\n${list}` };
  return { title: `${what} في الفرع الرئيسي`, details: `${list}\n\nراجع التغييرات على GitHub قبل الاعتماد. عند الرفض تبقى طلبات الدمج مفتوحة لمراجعتها يدوياً.` };
}

const prNote = (pr?: PullRequestRef) => (pr ? ` [PR #${pr.number} ${pr.state === 'merged' ? 'مدموج' : pr.state === 'merge_failed' ? 'تعذر دمجه' : 'مفتوح'}]` : '');

function githubBrief(t: RunTask) {
  const g = t.github!;
  return { repo: g.repo, branch: g.branch, commits: g.commits.length, pullRequest: g.pullRequest ? { ...g.pullRequest } : undefined, denied: g.denied.length };
}

function taskMarkdown(run: Run, t: RunTask, out: { title: string; summary: string; bullets: string[]; content: string }) {
  const a = AGENT_BY_ID[t.assignee];
  return [
    `# ${out.title}`,
    '',
    `- **المهمة:** ${t.title}`,
    `- **المنفّذ:** ${a.name} — ${a.title} (${DEPARTMENTS[a.dept].name})`,
    `- **أمر المدير:** ${run.command}`,
    `- **المصدر:** مُولّد بواسطة ${config.openai.provider} (${config.openai.model})`,
    '',
    `> ${out.summary}`,
    '',
    out.content,
    '',
  ].join('\n');
}

export function reportMarkdown(run: Run) {
  const r = run.report!;
  const lines = [
    `# ${r.title}`,
    '',
    `> تقرير حقيقي مولّد بواسطة ${config.openai.provider} (${config.openai.model}) — ArtiCode AI Company`,
    '',
    `**الأمر:** ${run.command}`,
    '',
    r.summary,
    '',
  ];
  if (r.highlights.length) lines.push('## أبرز النقاط', ...r.highlights.map((h) => `- ${h}`), '');
  if (run.approval) lines.push(`## القرار`, `${run.approval.title}: ${run.approval.status === 'approved' ? '✅ معتمد' : '✋ مرفوض'}`, '');
  const prs = run.github?.pullRequests ?? [];
  if (prs.length) {
    const st = (p: PullRequestRef) => (p.state === 'merged' ? '✅ مدموج' : p.state === 'merge_failed' ? `⚠️ تعذر الدمج: ${p.error ?? ''}` : '🟡 مفتوح بانتظار المراجعة');
    lines.push('## على GitHub', ...prs.map((p) => `- [${p.repo}#${p.number} ${p.title}](${p.url}) — ${AGENT_BY_ID[p.agent].name} — ${st(p)}`), '');
  }
  lines.push('## مخرجات الفريق', '');
  for (const t of run.tasks) {
    const a = AGENT_BY_ID[t.assignee];
    lines.push(`### ${t.output?.title ?? t.title} — ${a.name}`);
    if (t.output) lines.push('', t.output.content, '');
    else lines.push('', `⚠️ لم تكتمل: ${t.error ?? ''}`, '');
  }
  if (r.nextSteps.length) lines.push('## الخطوات التالية', ...r.nextSteps.map((n, i) => `${i + 1}. ${n}`), '');
  return lines.join('\n');
}
