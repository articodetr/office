// AI logic shared by the browser (Live AI mode without server) and the Node server.
// Pure TypeScript + fetch: no DOM, no Node APIs.
import { AGENTS, AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS, type DeptId } from '../data/departments';

export interface AIConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface PlanTask {
  title: string;
  assignee: string;
  brief: string;
  after: number[];
  /** owner/repo when the task must be done inside a GitHub repository (server only) */
  repo?: string;
}

export interface Plan {
  reply: string;
  summary: string;
  tasks: PlanTask[];
  approval: { title: string; details: string } | null;
}

export interface WorkerOutput {
  title: string;
  summary: string;
  bullets: string[];
  /** the full deliverable, in Markdown */
  content: string;
  handoff?: string;
}

export interface FinalSummary {
  title: string;
  summary: string;
  highlights: string[];
  nextSteps: string[];
}

export class AIError extends Error {}

export async function chatJSON<T>(cfg: AIConfig, system: string, user: string, signal?: AbortSignal): Promise<T> {
  if (!cfg.apiKey) throw new AIError('لم يتم إدخال مفتاح OpenAI API');
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new AIError('تعذّر الوصول إلى خادم OpenAI (تحقق من الاتصال بالإنترنت، أو شغّل المشروع محلياً إن كانت الصفحة مستضافة في بيئة تمنع الاتصالات الخارجية).');
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      msg = j?.error?.message || msg;
    } catch {
      /* ignore */
    }
    throw new AIError(msg);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new AIError('لم يصل رد من النموذج');
  try {
    return JSON.parse(content) as T;
  } catch {
    const m = String(content).match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]) as T;
    throw new AIError('تعذر قراءة رد النموذج بصيغة JSON');
  }
}

const TEAM = AGENTS.filter((a) => a.kind === 'specialist' || a.kind === 'manager')
  .map((a) => `- ${a.id}: ${a.name} — ${a.title} (${DEPARTMENTS[a.dept].name}) — ${a.skills.join('، ')}`)
  .join('\n');

export const PLANNER_PROMPT = `أنت "نور"، المساعدة التنفيذية في شركة تقنية اسمها ArtiCode يديرها وكلاء ذكاء اصطناعي.
مهمتك: تحليل أمر المدير التنفيذي وتقسيمه إلى مهام واضحة وتوزيعها على الفريق.
أعضاء الفريق (المعرّف: الاسم — الدور):
${TEAM}

القواعد:
- من 1 إلى 8 مهام. الطلب البسيط يكفيه مهمة أو مهمتان، والمشروع الكبير يحتاج أكثر.
- كل مهمة يجب أن ينتج عنها مخرج مكتوب حقيقي قابل للاستخدام (نص، خطة، مواصفات، كود، قائمة، تحليل...).
- إذا ذكر المدير موظفاً بالاسم فأسند المهمة إليه.
- اختر assignee من المعرّفات أعلاه فقط، ويفضّل المتخصصون.
- after: أرقام المهام (تبدأ من 0) التي يجب أن تنتهي قبل هذه المهمة، أو [].
- approval: قرار واحد مهم يحتاج موافقة المدير فعلاً (ميزانية، نشر، التزام خارجي)، أو null إن لم يوجد.
- اكتب بالعربية الفصحى المختصرة.
أعد JSON فقط بهذا الشكل:
{"reply":"رد قصير لنور على المدير","summary":"ملخص الخطة في جملة","tasks":[{"title":"","assignee":"","brief":"تفاصيل ما المطلوب بالضبط","after":[]}],"approval":{"title":"","details":""}}`;

export function workerPrompt(agentId: string) {
  const a = AGENT_BY_ID[agentId];
  return `أنت "${a.name}"، ${a.title} في شركة ArtiCode (${DEPARTMENTS[a.dept].name}).
دورك: ${a.role}
مهاراتك: ${a.skills.join('، ')}.
نفّذ المهمة المطلوبة فعلياً الآن، وقدّم المخرج النهائي كاملاً وجاهزاً للاستخدام، لا مجرد وصف لما ستفعله.
- content: المخرج الكامل بصيغة Markdown (عناوين وقوائم وجداول أو كود عند الحاجة). اجعله عملياً ومحدداً.
- لا تدّعِ أنك نفذت أفعالاً خارج النص (نشر، إرسال، شراء، دفع). إن احتاج الأمر خطوة بشرية فاذكرها كتوصية.
- اكتب بالعربية إلا إذا كانت المهمة تتطلب لغة أخرى (مثل الكود أو نص إنجليزي).
أعد JSON فقط: {"title":"عنوان المخرج","summary":"ملخص من جملتين","bullets":["أهم نقطة","...","..."],"content":"المخرج الكامل بصيغة Markdown","handoff":"جملة قصيرة لمن سيستلم المخرج"}`;
}

export const SUMMARIZER_PROMPT = `أنت "نور"، المساعدة التنفيذية في ArtiCode. اكتب تقريراً نهائياً موجزاً للمدير التنفيذي بناءً على مخرجات الفريق الحقيقية.
لا تضف إنجازات غير موجودة في المخرجات.
أعد JSON فقط: {"title":"","summary":"فقرة قصيرة","highlights":["","",""],"nextSteps":["","",""]}`;

export function sanitizePlan(p: Partial<Plan>): Plan {
  const valid = new Set(AGENTS.filter((a) => a.kind === 'specialist' || a.kind === 'manager').map((a) => a.id));
  const tasks = (Array.isArray(p.tasks) ? p.tasks : []).slice(0, 8).map((t, i) => {
    let assignee = String(t?.assignee || '').trim();
    if (!valid.has(assignee)) {
      const text = `${t?.title ?? ''} ${t?.brief ?? ''}`;
      const byName = AGENTS.find((a) => valid.has(a.id) && text.includes(a.name));
      if (byName) assignee = byName.id;
      else {
        const d = (WORK_DEPTS.find((d) => text.includes(DEPARTMENTS[d].short)) ?? WORK_DEPTS[i % 4]) as DeptId;
        const pool = AGENTS.filter((a) => a.dept === d && a.kind === 'specialist');
        assignee = pool[i % pool.length].id;
      }
    }
    const after = (Array.isArray(t?.after) ? t.after : []).filter((n) => Number.isInteger(n) && n >= 0 && n < i);
    const repo = typeof t?.repo === 'string' && t.repo.trim() ? t.repo.trim() : undefined;
    return { title: String(t?.title || `مهمة ${i + 1}`).slice(0, 120), assignee, brief: String(t?.brief || ''), after, ...(repo ? { repo } : {}) };
  });
  if (!tasks.length) throw new AIError('لم يُرجع النموذج أي مهام');
  return {
    reply: String(p.reply || 'قسمت الأمر إلى مهام وسأبدأ التنفيذ.'),
    summary: String(p.summary || ''),
    tasks,
    approval: p.approval && p.approval.title ? { title: String(p.approval.title), details: String(p.approval.details || '') } : null,
  };
}

/** `context` adds facts only the server knows (connected GitHub repositories, team access rights). */
export async function planCommand(cfg: AIConfig, command: string, signal?: AbortSignal, context = '') {
  return sanitizePlan(await chatJSON<Plan>(cfg, PLANNER_PROMPT + context,`أمر المدير التنفيذي:\n${command}`, signal));
}

export async function runWorker(
  cfg: AIConfig,
  agentId: string,
  command: string,
  task: { title: string; brief: string },
  deps: { title: string; summary: string; content?: string }[],
  signal?: AbortSignal,
): Promise<WorkerOutput> {
  const ctx = deps.length
    ? `\n\nمخرجات زملائك التي تبني عليها:\n${deps
        .map((d) => `### ${d.title}\n${d.summary}${d.content ? `\n${d.content.slice(0, 2500)}` : ''}`)
        .join('\n\n')}`
    : '';
  const r = await chatJSON<Partial<WorkerOutput>>(cfg, workerPrompt(agentId), `أمر المدير التنفيذي: ${command}\nمهمتك: ${task.title}\nالتفاصيل: ${task.brief}${ctx}`, signal);
  return {
    title: String(r.title || task.title),
    summary: String(r.summary || ''),
    bullets: Array.isArray(r.bullets) ? r.bullets.map(String).slice(0, 6) : [],
    content: String(r.content || r.summary || ''),
    handoff: r.handoff ? String(r.handoff) : undefined,
  };
}

export async function summarizeRun(
  cfg: AIConfig,
  command: string,
  items: { title: string; agent: string; output?: { title: string; summary: string } }[],
  approval: { title: string; approved: boolean } | null,
  signal?: AbortSignal,
): Promise<FinalSummary> {
  const material = items.map((t) => `- ${t.title} (${t.agent}): ${t.output ? `${t.output.title} — ${t.output.summary}` : 'لم تكتمل'}`).join('\n');
  const s = await chatJSON<Partial<FinalSummary>>(
    cfg,
    SUMMARIZER_PROMPT,
    `الأمر: ${command}\n${approval ? `قرار المدير: ${approval.title} → ${approval.approved ? 'معتمد' : 'مرفوض'}\n` : ''}المخرجات:\n${material}`,
    signal,
  );
  return {
    title: String(s.title || 'التقرير النهائي'),
    summary: String(s.summary || ''),
    highlights: Array.isArray(s.highlights) ? s.highlights.map(String).slice(0, 5) : [],
    nextSteps: Array.isArray(s.nextSteps) ? s.nextSteps.map(String).slice(0, 5) : [],
  };
}
