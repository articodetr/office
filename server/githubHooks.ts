// GitHub as a place to give orders: label an issue, or comment "/omar …" / "/articode …", and the team works on it.
// Nour answers in the issue (plan + final report). Only GITHUB_ALLOWED_USERS can give orders.
import crypto from 'node:crypto';
import { AGENTS, AGENT_BY_ID } from '../src/data/agents';
import { DEPARTMENTS } from '../src/data/departments';
import { accessLoadError } from './access';
import { config, githubEnabled } from './config';
import * as GH from './github';
import { BusyError, type Orchestrator } from './orchestrator';
import type { GitHubOrigin, PullRequestRef, Run, RunEvent } from './types';

const G = config.github;

export function validGitHubSignature(raw: Buffer, header: string | undefined) {
  if (!G.webhookSecret) return false; // refused until a secret is configured: the URL is public
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', G.webhookSecret).update(raw).digest('hex');
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

const WORKERS = AGENTS.filter((a) => a.kind === 'manager' || a.kind === 'specialist');
const NOUR = ['articode', 'nour', 'نور', 'team', 'الفريق'];

/** "omar" / "عمر" / "agent:omar" → agent id */
function agentByHandle(h: string) {
  const k = h.replace(/^agent[:/-]/i, '').trim().toLowerCase();
  return WORKERS.find((a) => a.id === k || a.name === k)?.id;
}

const allowed = (login: string) => G.allowedUsers.includes(login.toLowerCase());
const seen = new Set<string>();

function issueCommand(issue: any, repo: string, agent?: string) {
  const who = agent ? `${AGENT_BY_ID[agent].name}، ` : '';
  return `${who}نفّذ المطلوب في ${issue.pull_request ? 'Pull Request' : 'Issue'} #${issue.number} في المستودع ${repo}.
العنوان: ${issue.title}
نص الـ Issue (كتبه ${issue.user?.login ?? '—'}):
${String(issue.body ?? '').slice(0, 4000) || '(بدون وصف)'}`;
}

function startFrom(orch: Orchestrator, command: string, origin: GitHubOrigin, reactTo: { issue?: number; comment?: number }) {
  try {
    orch.start(command, 'github', undefined, origin);
    void GH.react(origin.repo, reactTo, 'eyes');
    return 'started';
  } catch (e) {
    const msg = e instanceof BusyError ? '⏳ نور مشغولة الآن بمهمة أخرى. أعد المحاولة بعد انتهائها (أعد إضافة الـ label أو اكتب التعليق مرة أخرى).' : `⚠️ تعذر بدء المهمة: ${(e as Error).message}`;
    GH.comment(origin.repo, origin.number, msg + nourSig()).catch(() => {});
    return 'busy';
  }
}

const nourSig = () => `\n\n---\n<sub>🤖 نور — المساعدة التنفيذية · ArtiCode AI</sub>\n<!-- articode:agent=nour -->`;

export async function handleGitHubEvent(event: string, delivery: string, payload: any, orch: Orchestrator): Promise<string> {
  if (delivery) {
    if (seen.has(delivery)) return 'duplicate';
    seen.add(delivery);
    if (seen.size > 2000) seen.delete(seen.values().next().value as string);
  }
  if (event === 'ping') return 'pong';
  const repo = String(payload?.repository?.full_name ?? '');
  if (!G.repos.includes(repo)) {
    console.warn(`[github] حدث من مستودع غير مضاف (${repo || '—'}). أضفه إلى GITHUB_REPOS إن أردت.`);
    return 'repo not allowed';
  }
  const sender = String(payload?.sender?.login ?? '');
  if (payload?.sender?.type === 'Bot') return 'bot';

  if (event === 'issues' && payload.action === 'labeled') {
    const label = String(payload.label?.name ?? '');
    const agent = /^agent[:/-]/i.test(label) ? agentByHandle(label) : undefined;
    if (label.toLowerCase() !== G.triggerLabel.toLowerCase() && !agent) return 'ignored label';
    if (!allowed(sender)) {
      console.warn(`[github] ${sender} أضاف label التشغيل لكنه غير موجود في GITHUB_ALLOWED_USERS.`);
      return 'user not allowed';
    }
    const issue = payload.issue;
    const origin: GitHubOrigin = { repo, number: issue.number, url: issue.html_url, title: String(issue.title ?? ''), by: sender, isPull: !!issue.pull_request, agent };
    return startFrom(orch, issueCommand(issue, repo, agent), origin, { issue: issue.number });
  }

  if (event === 'issue_comment' && payload.action === 'created') {
    const body = String(payload.comment?.body ?? '');
    if (body.includes('<!-- articode:')) return 'own comment';
    const m = body.trim().match(/^\/([\p{L}\w-]+)[\s:،,]+([\s\S]+)$/u);
    if (!m) return 'no command';
    const handle = m[1].toLowerCase();
    const agent = NOUR.includes(handle) ? undefined : agentByHandle(handle);
    if (!agent && !NOUR.includes(handle)) return 'unknown handle';
    if (!allowed(sender)) {
      console.warn(`[github] أمر من ${sender} تم تجاهله: غير موجود في GITHUB_ALLOWED_USERS.`);
      return 'user not allowed';
    }
    const issue = payload.issue;
    const kind = issue.pull_request ? 'Pull Request' : 'Issue';
    const command = `${agent ? `${AGENT_BY_ID[agent].name}، ` : ''}${m[2].trim().slice(0, 3000)}

(السياق: الأمر كُتب كتعليق على ${kind} #${issue.number} في المستودع ${repo} بعنوان «${issue.title}». اقرأه بالأداة read_issue عند الحاجة.)`;
    const origin: GitHubOrigin = { repo, number: issue.number, url: issue.html_url, title: String(issue.title ?? ''), by: sender, isPull: !!issue.pull_request, agent };
    return startFrom(orch, command, origin, { comment: payload.comment?.id });
  }
  return 'ignored';
}

// ------------------------------------------------------------------ Nour answers in the issue

const prLine = (p: PullRequestRef) => `- [#${p.number} ${p.title}](${p.url}) — ${AGENT_BY_ID[p.agent].name} — ${p.state === 'merged' ? '✅ مدموج' : p.state === 'merge_failed' ? `⚠️ تعذر الدمج (${p.error ?? ''})` : '🟡 مفتوح للمراجعة'}`;

export function attachGitHubNotifications(orch: Orchestrator) {
  if (!githubEnabled()) return;
  orch.on((ev: RunEvent, run: Run) => {
    const o = run.github?.origin;
    if (!o) return;
    const post = (body: string) => GH.comment(o.repo, o.number, body + nourSig()).catch((e) => console.warn('[github] تعذر التعليق:', e.message));
    switch (ev.type) {
      case 'run.planned': {
        const list = run.tasks.map((t, i) => `${i + 1}. **${t.title}** — ${AGENT_BY_ID[t.assignee].name} (${DEPARTMENTS[t.dept].short})${t.repo ? ` · \`${t.repo}\`` : ''}`).join('\n');
        void post(`📋 ${run.plan?.reply ?? 'استلمت المهمة.'}\n\n${list}`);
        break;
      }
      case 'approval.requested':
        void post(`🔔 **بانتظار موافقة المدير التنفيذي:** ${run.approval?.title}`);
        break;
      case 'run.completed': {
        const r = run.report!;
        const prs = run.github?.pullRequests ?? [];
        void post(
          [
            `### 🏁 ${r.title}`,
            '',
            r.summary,
            '',
            prs.length ? `**طلبات الدمج:**\n${prs.map(prLine).join('\n')}` : '',
            '',
            `**المخرجات:**\n${run.tasks.map((t) => `- ${AGENT_BY_ID[t.assignee].name}: ${t.output?.title ?? t.title}${t.status === 'failed' ? ' ⚠️' : ''}`).join('\n')}`,
            r.nextSteps.length ? `\n**الخطوات التالية:**\n${r.nextSteps.map((n, i) => `${i + 1}. ${n}`).join('\n')}` : '',
          ]
            .filter((x, i, a) => !(x === '' && a[i - 1] === ''))
            .join('\n'),
        );
        break;
      }
      case 'run.failed':
        void post(`❌ توقفت المهمة: ${run.error}`);
        break;
      case 'run.cancelled':
        void post('🛑 أُلغيت المهمة.');
        break;
    }
  });
}

// ------------------------------------------------------------------ status

export async function checkGitHub() {
  if (!githubEnabled()) return;
  try {
    const me = await GH.whoami();
    for (const r of G.repos) await GH.repoInfo(r).catch((e) => console.warn(`  ⚠️  GitHub: تعذر الوصول إلى ${r}: ${e.message}`));
    return me.login;
  } catch (e) {
    console.warn(`  ⚠️  GitHub: ${(e as Error).message}`);
  }
}

export function githubInfo() {
  return {
    enabled: githubEnabled(),
    login: GH.cachedLogin(),
    repos: githubEnabled() ? G.repos : [],
    webhook: !!G.webhookSecret,
    allowed: G.allowedUsers.length,
    merge: G.merge,
    accessError: accessLoadError() || undefined,
  };
}
