import { useEffect, useMemo, useState } from 'react';
import { LuX } from 'react-icons/lu';
import { AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS } from '../data/departments';
import { aiLabel, store, useStore } from '../sim/store';
import { Avatar, DeptChip, ProgressRing, SourceBadge, StatusPill, agentName, cx, fmtClock, usePresence } from './common';
import { TaskCard } from './OpsPanel';
import { DeliverableVisual } from './visuals';
import { openViewer } from './Archive';

type Tab = 'role' | 'tasks' | 'log' | 'results' | 'chat';

export function AgentPanel({ inStage }: { inStage?: boolean }) {
  const selected = useStore((s) => s.selected);
  const [last, setLast] = useState<string | null>(selected);
  useEffect(() => {
    if (selected) setLast(selected);
  }, [selected]);
  const { mounted, leaving } = usePresence(!!selected, 250);
  if (!mounted || !last) return null;
  return <Panel id={last} leaving={leaving} inStage={inStage} />;
}

function Panel({ id, leaving, inStage }: { id: string; leaving: boolean; inStage?: boolean }) {
  const a = AGENT_BY_ID[id];
  const D = DEPARTMENTS[a.dept];
  const [tab, setTab] = useState<Tab>('tasks');
  const { rt, allTasks, allMessages, mode, gh, ai } = useStore((s) => ({ rt: s.agents[id], allTasks: s.tasks, allMessages: s.messages, mode: s.mode, gh: s.server.github, ai: aiLabel(s) }));
  const tasks = useMemo(() => allTasks.filter((t) => t.assignee === id || (a.kind === 'manager' && t.dept === a.dept) || id === 'nour'), [allTasks, id]);
  const messages = useMemo(() => allMessages.filter((m) => m.from === id || m.to === id || m.to.split(',').includes(id)), [allMessages, id]);
  const own = tasks.filter((t) => t.assignee === id);
  const current = own.find((t) => t.id === rt.taskId) ?? own.find((t) => t.status === 'in_progress');
  const results = own.filter((t) => t.status === 'done' && t.output);
  const teamTasks = tasks.filter((t) => t.assignee !== id);
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'role', label: 'الدور' },
    { id: 'tasks', label: 'المهام', n: own.length },
    { id: 'log', label: 'سجل العمل', n: rt.log.length },
    { id: 'results', label: 'النتائج', n: results.length },
    { id: 'chat', label: 'المحادثات', n: messages.length },
  ];
  const overall = own.length ? own.reduce((s, t) => s + (t.status === 'done' ? 1 : t.progress), 0) / own.length : 0;

  return (
    <div
      className={cx(
        'glass-strong z-40 flex flex-col overflow-hidden rounded-3xl',
        inStage ? 'absolute end-[2.5cqmin] top-[12cqmin] bottom-[12cqmin] w-[min(400px,44cqw)]' : 'fixed bottom-[104px] end-4 top-[92px] w-[400px]',
        leaving ? 'opacity-0 transition-opacity duration-200' : 'animate-slide-end',
      )}
      data-testid="agent-panel"
    >
      <div className="relative overflow-hidden p-5 pb-4" style={{ background: `radial-gradient(120% 120% at 100% 0%, ${D.color}33, transparent 60%)` }}>
        <button onClick={() => store.set({ selected: null })} className="btn absolute end-3 top-3 h-8 w-8 rounded-full p-0!" aria-label="إغلاق" data-testid="agent-close">
          <LuX />
        </button>
        <div className="flex items-center gap-4">
          <ProgressRing value={current ? current.progress : overall} size={70} stroke={4} color={D.color}>
            <Avatar id={id} size={54} ring={false} />
          </ProgressRing>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-white">{a.name}</span>
              {a.kind !== 'human' && <span className="chip border-cyan-300/30 bg-cyan-300/10 text-[10px] text-cyan-200">وكيل ذكاء اصطناعي</span>}
            </div>
            <div className="text-[13px] text-slate-300">{a.title}</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <DeptChip dept={a.dept} />
              <StatusPill status={rt.status} gender={a.gender} small />
            </div>
          </div>
        </div>
        {current && (
          <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-3">
            <div className="text-[11px] text-slate-400">المهمة الحالية</div>
            <div className="mt-0.5 text-[13px] font-bold text-white">{current.title}</div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${current.progress * 100}%`, background: D.color, boxShadow: `0 0 10px ${D.color}` }} />
              </div>
              <span className="num text-xs font-bold" style={{ color: D.color }}>
                {Math.round(current.progress * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-1 overflow-x-auto border-y border-white/8 px-3 py-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cx('shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] font-bold transition', tab === t.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200')} data-testid={`agent-tab-${t.id}`}>
            {t.label}
            {t.n ? <span className="num ms-1 text-[10px] opacity-60">{t.n}</span> : null}
          </button>
        ))}
      </div>
      <div className="scroll-thin flex-1 space-y-2 overflow-y-auto p-4">
        {tab === 'role' && (
          <div className="space-y-4 animate-fade-in">
            <p className="text-[13px] leading-7 text-slate-200">{a.role}</p>
            <div>
              <div className="mb-2 text-[11px] font-bold text-slate-400">المهارات</div>
              <div className="flex flex-wrap gap-1.5">
                {a.skills.map((s) => (
                  <span key={s} className="chip text-slate-200">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            {gh.enabled && gh.team[id] && (
              <div className="rounded-xl border border-violet-400/20 bg-violet-400/[0.05] p-3" data-testid="agent-github-access">
                <div className="mb-1 text-[11px] font-bold text-violet-200">🐙 صلاحيات GitHub</div>
                <div className="text-[12px] leading-6 text-slate-200">{gh.team[id]}</div>
                <div className="mt-1 text-[10.5px] leading-5 text-slate-400">يعمل على فرعه الخاص ويفتح Pull Request، والدمج في الفرع الرئيسي {gh.merge === 'approval' ? 'بموافقتك فقط' : 'يدوي من GitHub'}.</div>
              </div>
            )}
            {a.kind !== 'human' && (
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-[11.5px] leading-6 text-slate-400">
                {mode === 'live' ? `في وضع الذكاء الحي يُنفذ هذا الوكيل مهامه فعلياً عبر نموذج ${ai} حسب دوره ومهاراته.` : 'في وضع العرض يتبع هذا الوكيل سيناريو معداً مسبقاً للتصوير، ومخرجاته أمثلة توضيحية.'}
              </div>
            )}
          </div>
        )}
        {tab === 'tasks' && (
          <>
            {own.length === 0 && <div className="py-8 text-center text-[12px] text-slate-500">لا توجد مهام مسندة حالياً.</div>}
            {own.map((t) => (
              <TaskCard key={t.id} t={t} />
            ))}
            {(a.kind === 'manager' || id === 'nour') && teamTasks.length > 0 && (
              <>
                <div className="pt-3 text-[11px] font-bold text-slate-400">{id === 'nour' ? 'كل مهام الشركة' : 'مهام الفريق'}</div>
                {teamTasks.map((t) => (
                  <TaskCard key={t.id} t={t} compact />
                ))}
              </>
            )}
          </>
        )}
        {tab === 'log' &&
          (rt.log.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-slate-500">لا يوجد نشاط مسجل بعد.</div>
          ) : (
            [...rt.log].reverse().map((l, i) => (
              <div key={i} className="flex gap-3 animate-fade-in">
                <div className="flex flex-col items-center">
                  <span className="mt-1 h-2 w-2 rounded-full" style={{ background: l.kind === 'done' ? '#34d399' : l.kind === 'alert' ? '#f97316' : l.kind === 'task' ? D.color : '#64748b' }} />
                  <span className="w-px flex-1 bg-white/10" />
                </div>
                <div className="pb-3">
                  <div className="num text-[10px] text-slate-500">{fmtClock(l.t)}</div>
                  <div className="text-[12.5px] text-slate-200">{l.text}</div>
                </div>
              </div>
            ))
          ))}
        {tab === 'results' &&
          (results.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-slate-500">ستظهر النتائج هنا عند إنجاز المهام.</div>
          ) : (
            results.map((t) => (
              <div key={t.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 animate-fade-up">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="text-[13px] font-bold text-white">{t.output!.title}</div>
                  <SourceBadge source={t.source} />
                </div>
                <p className="text-[12px] leading-6 text-slate-300">{t.output!.summary}</p>
                {t.output!.bullets && (
                  <ul className="mt-2 space-y-1">
                    {t.output!.bullets.map((b) => (
                      <li key={b} className="flex gap-2 text-[12px] text-slate-300">
                        <span style={{ color: D.color }}>◆</span>
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
                {t.output!.visual && <DeliverableVisual id={t.output!.visual} />}
                {t.output!.content && (
                  <button className="btn mt-3 h-8 w-full rounded-lg text-[11.5px]" onClick={() => openViewer(t.output!.title, t.output!.content!, t.output!.file, store.get().server.runId ?? undefined)}>
                    عرض المخرج كاملاً
                  </button>
                )}
              </div>
            ))
          ))}
        {tab === 'chat' &&
          (messages.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-slate-500">لا توجد محادثات بعد.</div>
          ) : (
            messages.map((m) => {
              const mine = m.from === id;
              return (
                <div key={m.id} className={cx('flex gap-2', mine ? 'flex-row-reverse' : '')}>
                  <Avatar id={m.from.split(',')[0]} size={24} ring={false} />
                  <div className={cx('max-w-[80%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed', mine ? 'text-slate-950' : 'bg-white/[0.06] text-slate-100')} style={mine ? { background: D.color } : undefined}>
                    <div className={cx('mb-0.5 text-[10px] font-bold', mine ? 'text-slate-900/70' : 'text-slate-400')}>
                      {agentName(m.from)} ← {agentName(m.to)}
                    </div>
                    {m.text}
                  </div>
                </div>
              );
            })
          ))}
      </div>
    </div>
  );
}
