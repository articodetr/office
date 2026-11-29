// Live AI Mode in the browser (used when no ArtiCode server is running).
// When the server is available, real runs go through src/sim/serverBridge.ts instead.
import { AGENT_BY_ID, managerOf } from '../data/agents';
import { chatJSON, planCommand, runWorker, summarizeRun, type AIConfig, type Plan } from '../shared/ai';
import type { Beat, TaskDef } from './director';
import { cap, ea, handoff, join, phase, think, wait } from './scenarios/helpers';
import { store } from './store';
import type { Deliverable, LiveConfig, Report } from './types';

export { chatJSON };

const cfgOf = (l: LiveConfig): AIConfig => ({ apiKey: l.apiKey, model: l.model, baseUrl: l.baseUrl });

export async function testConnection(cfg: LiveConfig) {
  const r = await chatJSON<{ ok: boolean }>(cfgOf(cfg), 'Reply with JSON only.', 'Return {"ok": true}');
  return !!r.ok;
}

/** Ordered layers of task indexes respecting `after` dependencies. */
export function dependencyLayers(plan: Plan): number[][] {
  const done = new Set<number>();
  const layers: number[][] = [];
  let guard = 0;
  while (done.size < plan.tasks.length && guard++ < 12) {
    let layer = plan.tasks.map((_, i) => i).filter((i) => !done.has(i) && plan.tasks[i].after.every((d) => done.has(d)));
    if (!layer.length) layer = plan.tasks.map((_, i) => i).filter((i) => !done.has(i));
    layers.push(layer);
    layer.forEach((i) => done.add(i));
  }
  return layers;
}

/** Build the beats for a browser-side live run. Later beats are inserted once the plan arrives. */
export function liveBeats(command: string): Beat[] {
  const cfg = () => cfgOf(store.get().live);
  const outputs = new Map<string, Deliverable>();

  return [
    cap('وضع الذكاء الحي', 'تحليل وتنفيذ حقيقي عبر OpenAI'),
    phase('استلام الأمر'),
    handoff('ceo', 'nour', command.length > 60 ? command.slice(0, 60) + '…' : command),
    ea('استلمت الأمر 🔗 أحلله الآن باستخدام OpenAI…'),
    think('nour', 'أحلل الأمر وأخطط المهام…', 2),
    { t: 'status', who: 'nour', status: 'thinking' },
    {
      t: 'call',
      label: 'plan',
      run: async () => {
        const plan = await planCommand(cfg(), command);
        const defs: TaskDef[] = plan.tasks.map((t, i) => ({ id: `live-${i}`, title: t.title, assignee: t.assignee, dept: AGENT_BY_ID[t.assignee].dept, detail: t.brief }));
        const depts = [...new Set(defs.map((d) => d.dept))];
        const beats: Beat[] = [
          { t: 'status', who: 'nour', status: 'idle' },
          phase('تقسيم المهام'),
          cap('نور قسّمت الأمر', `${defs.length} مهام على ${depts.length} إدارات — خطة حقيقية من النموذج`),
          { t: 'plan', tasks: defs },
          ea(`${plan.reply}\n\n📋 ${plan.summary}`),
          phase('توزيع المهام'),
          { t: 'brief', from: 'nour', to: depts.map((d) => managerOf(d).id), text: plan.summary || 'موجز المهام' },
        ];
        for (const layer of dependencyLayers(plan)) {
          beats.push(phase('التنفيذ'));
          for (const i of layer) {
            const def = defs[i];
            const t = plan.tasks[i];
            const mgr = managerOf(def.dept).id;
            beats.push({ t: 'assign', task: def.id, from: mgr === def.assignee ? 'nour' : mgr, note: t.brief || def.title });
            beats.push({
              t: 'work',
              task: def.id,
              dur: 12,
              live: async () => {
                const deps = t.after.map((d) => outputs.get(defs[d].id)).filter(Boolean) as Deliverable[];
                const out = await runWorker(cfg(), def.assignee, command, { title: def.title, brief: t.brief }, deps);
                const d: Deliverable = { title: out.title, summary: out.summary, bullets: out.bullets, content: out.content };
                outputs.set(def.id, d);
                return d;
              },
            });
          }
          beats.push(join(...layer.map((i) => defs[i].id)));
        }
        if (plan.approval) beats.push(phase('طلب الموافقة'), { t: 'approval', title: plan.approval.title, details: plan.approval.details, by: 'nour', walk: true });
        beats.push(phase('التقرير النهائي'), think('nour', 'أكتب التقرير النهائي…', 2), { t: 'status', who: 'nour', status: 'thinking' });
        beats.push({
          t: 'call',
          label: 'summary',
          run: async () => {
            const tasks = store.get().tasks;
            const ap = store.get().approvals.at(-1);
            const sum = await summarizeRun(
              cfg(),
              command,
              tasks.map((t) => ({ title: t.title, agent: AGENT_BY_ID[t.assignee].name, output: t.output })),
              ap ? { title: ap.title, approved: ap.status === 'approved' } : null,
            );
            const report = (): Report => ({
              ...sum,
              scenarioId: null,
              source: 'live',
              sections: store
                .get()
                .tasks.filter((t) => t.output)
                .map((t) => ({ title: t.output!.title, agentId: t.assignee, dept: t.dept, body: t.output!.summary, bullets: t.output!.bullets, content: t.output!.content })),
              stats: { tasks: 0, agents: 0, messages: 0, seconds: 0, approvals: 0 },
            });
            return [{ t: 'status', who: 'nour', status: 'idle' }, wait(0.4), { t: 'fx', kind: 'celebrate' }, ea('اكتمل التنفيذ ✅ التقرير النهائي (نتائج حقيقية من OpenAI) جاهز.'), { t: 'report', build: report }];
          },
        });
        return beats;
      },
    },
  ];
}
