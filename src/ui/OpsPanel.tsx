import { useEffect, useMemo, useRef } from 'react';
import { LuHistory, LuListChecks, LuMessagesSquare } from 'react-icons/lu';
import { AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS } from '../data/departments';
import { selectAgent } from '../sim/controller';
import { store, useStore } from '../sim/store';
import type { Message, Task } from '../sim/types';
import { Avatar, ProgressBar, agentName, cx, fmtClock } from './common';

const TASK_STATUS: Record<Task['status'], [string, string]> = {
  planned: ['مخططة', '#94a3b8'],
  assigned: ['مُسندة', '#60a5fa'],
  in_progress: ['قيد التنفيذ', '#22d3ee'],
  done: ['مكتملة', '#34d399'],
  blocked: ['متعثرة', '#f87171'],
};

export function TaskCard({ t, compact }: { t: Task; compact?: boolean }) {
  const D = DEPARTMENTS[t.dept];
  const [label, color] = TASK_STATUS[t.status];
  return (
    <button onClick={() => selectAgent(t.assignee)} className={cx('w-full rounded-xl border bg-white/[0.03] text-start transition hover:bg-white/[0.06] animate-fade-up', compact ? 'p-2' : 'p-2.5')} style={{ borderColor: t.status === 'in_progress' ? D.color + '66' : 'rgba(255,255,255,.08)' }}>
      <div className="flex items-start gap-2">
        <Avatar id={t.assignee} size={compact ? 22 : 26} ring={false} />
        <div className="min-w-0 flex-1">
          <div className={cx('font-semibold leading-snug text-white', compact ? 'text-[11.5px]' : 'text-[12.5px]')}>{t.title}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
            <span>{AGENT_BY_ID[t.assignee].name}</span>
            <span className="opacity-40">•</span>
            <span style={{ color }}>{label}</span>
            {t.source === 'live' && <span className="text-emerald-300">● حقيقي</span>}
          </div>
        </div>
        {t.status === 'done' && <span className="text-emerald-300">✓</span>}
      </div>
      {(t.status === 'in_progress' || t.status === 'done') && <ProgressBar value={t.progress} color={t.status === 'done' ? '#34d399' : D.color} className="mt-2" animated={t.status === 'in_progress'} />}
    </button>
  );
}

function MessageRow({ m }: { m: Message }) {
  const icon = m.kind === 'handoff' ? '↗' : m.kind === 'approval' ? '🔔' : m.kind === 'report' ? '✓' : '💬';
  return (
    <div className="flex gap-2 rounded-xl border border-white/6 bg-white/[0.025] p-2 animate-fade-up">
      <Avatar id={m.from.split(',')[0]} size={24} ring={false} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-[10.5px] text-slate-400">
          <span className="font-bold text-slate-200">{agentName(m.from)}</span>
          <span>←</span>
          <span className="truncate">{agentName(m.to)}</span>
          <span className="ms-auto num text-[10px] text-slate-500">{fmtClock(m.t)}</span>
        </div>
        <div className="mt-0.5 text-[12px] leading-snug text-slate-100">
          <span className="me-1 opacity-70">{icon}</span>
          {m.text}
        </div>
      </div>
    </div>
  );
}

export function OpsPanel() {
  const { tab, tasks, messages, agents } = useStore((s) => ({ tab: s.ui.sidePanel, tasks: s.tasks, messages: s.messages, agents: s.agents }));
  const listRef = useRef<HTMLDivElement>(null);
  const log = useMemo(
    () =>
      Object.entries(agents)
        .flatMap(([id, a]) => a.log.map((l) => ({ ...l, id })))
        .sort((a, b) => b.t - a.t)
        .slice(0, 80),
    [agents],
  );
  useEffect(() => {
    if (tab === 'comms') listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, tab]);
  const done = tasks.filter((t) => t.status === 'done').length;
  const working = tasks.filter((t) => t.status === 'in_progress').length;

  const tabs = [
    { id: 'tasks', label: 'المهام', icon: <LuListChecks />, n: tasks.length },
    { id: 'comms', label: 'التواصل', icon: <LuMessagesSquare />, n: messages.length },
    { id: 'log', label: 'السجل', icon: <LuHistory />, n: log.length },
  ] as const;

  return (
    <aside className="glass fixed bottom-[104px] end-4 top-[92px] z-20 flex w-[340px] flex-col overflow-hidden rounded-2xl animate-slide-end" data-testid="ops-panel">
      <div className="grid grid-cols-3 gap-2 border-b border-white/8 p-3">
        <Stat label="المهام" value={tasks.length} color="#e2e8f0" />
        <Stat label="قيد التنفيذ" value={working} color="#22d3ee" />
        <Stat label="مكتملة" value={done} color="#34d399" />
      </div>
      <div className="flex gap-1 border-b border-white/8 p-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => store.ui({ sidePanel: t.id })} className={cx('flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-bold transition', tab === t.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200')} data-testid={`tab-${t.id}`}>
            {t.icon}
            {t.label}
            <span className="num rounded bg-white/8 px-1 text-[10px]">{t.n}</span>
          </button>
        ))}
      </div>
      <div ref={listRef} className="scroll-thin flex-1 space-y-2 overflow-y-auto p-3">
        {tab === 'tasks' &&
          (tasks.length === 0 ? (
            <Empty text="لا توجد مهام بعد. أرسل أمراً أو شغّل سيناريو." />
          ) : (
            WORK_DEPTS.map((d) => {
              const list = tasks.filter((t) => t.dept === d);
              if (!list.length) return null;
              const D = DEPARTMENTS[d];
              const dd = list.filter((t) => t.status === 'done').length;
              return (
                <div key={d} className="space-y-1.5">
                  <div className="flex items-center gap-2 px-1 pt-1 text-[11.5px] font-bold" style={{ color: D.color }}>
                    <span className="font-display">{D.icon}</span>
                    {D.name}
                    <span className="ms-auto num text-slate-400">
                      {dd}/{list.length}
                    </span>
                  </div>
                  {list.map((t) => (
                    <TaskCard key={t.id} t={t} />
                  ))}
                </div>
              );
            })
          ))}
        {tab === 'comms' && (messages.length === 0 ? <Empty text="ستظهر هنا الرسائل وتسليمات العمل بين الموظفين." /> : messages.map((m) => <MessageRow key={m.id} m={m} />))}
        {tab === 'log' &&
          (log.length === 0 ? (
            <Empty text="سجل العمل فارغ حالياً." />
          ) : (
            log.map((l, i) => (
              <div key={i} className="flex items-start gap-2 text-[11.5px]">
                <span className="num mt-0.5 w-10 shrink-0 text-[10px] text-slate-500">{fmtClock(l.t)}</span>
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: DEPARTMENTS[AGENT_BY_ID[l.id].dept].color }} />
                <span className="text-slate-300">
                  <b className="text-white">{AGENT_BY_ID[l.id].name}:</b> {l.text}
                </span>
              </div>
            ))
          ))}
      </div>
    </aside>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-2 py-1.5 text-center">
      <div className="num text-xl font-bold" style={{ color }}>
        {value}
      </div>
      <div className="text-[10.5px] text-slate-400">{label}</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="grid h-40 place-items-center px-6 text-center text-[12px] text-slate-500">{text}</div>;
}
