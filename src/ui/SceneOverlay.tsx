import { useEffect, useRef } from 'react';
import { AGENTS, AGENT_BY_ID, STATUS_COLOR, statusLabel } from '../data/agents';
import { DEPARTMENTS, WORK_DEPTS, type DeptId } from '../data/departments';
import { ROOMS } from '../data/layout';
import type { OfficeEngine } from '../engine/engine';
import { clamp } from '../engine/math';
import { selectAgent } from '../sim/controller';
import { store, useStore } from '../sim/store';
import { cx } from './common';

type AnchorSpec = { kind: 'agent'; id: string } | { kind: 'fixed'; p: [number, number, number] };
type Anchor = AnchorSpec & { el: HTMLElement };

const ROOM_LABELS: { key: string; text: string; p: [number, number, number]; color: string }[] = [
  { key: 'ceo', text: 'مكتب المدير التنفيذي', p: [-9.2, 3.1, -4.6], color: '#FBBF24' },
  { key: 'ea', text: 'المساعدة التنفيذية', p: [-2.6, 2.6, -5.6], color: '#FBBF24' },
  { key: 'meet', text: 'غرفة الاجتماعات', p: [4.9, 3.1, -4.4], color: '#C4B5FD' },
  { key: 'core', text: 'نواة الذكاء الاصطناعي', p: [ROOMS.aiCore.x, 2.75, ROOMS.aiCore.z], color: '#67E8F9' },
  { key: 'coffee', text: 'ركن القهوة', p: [9.8, 1.9, 8.6], color: '#FDBA74' },
];

export function SceneOverlay({ engine, recording, portrait }: { engine: OfficeEngine | null; recording: boolean; portrait?: boolean }) {
  const anchors = useRef(new Map<string, Anchor>());
  const bubbles = useRef(new Map<string, HTMLElement>());
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!engine) return;
    return engine.onFrame((e) => {
      // from afar the building is shown closed: name tags and room labels would float over its roof
      const hidden = e.exterior ? '1' : '0';
      if (root.current && root.current.dataset.hidden !== hidden) {
        root.current.dataset.hidden = hidden;
        root.current.style.display = e.exterior ? 'none' : '';
      }
      if (e.exterior) return;
      const ppu = e.pxPerUnit();
      const k = clamp(0.55 + ppu / 170, 0.72, 1.3) * (recording ? (portrait ? 1.3 : 1.08) : 1);
      const simTime = store.get().simTime;
      const hovered = e.hovered;
      for (const [key, a] of anchors.current) {
        let p: [number, number, number];
        if (a.kind === 'agent') {
          const w = e.world.anchor(a.id, 0.12);
          p = e.project(w);
        } else p = e.project(a.p);
        const fixedScale = a.kind === 'fixed' ? clamp(0.5 + ppu / 160, 0.6, 1.15) : k;
        a.el.style.transform = `translate3d(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px, 0) translate(-50%, -100%) scale(${fixedScale.toFixed(3)})`;
        if (a.kind === 'agent') {
          a.el.dataset.hover = hovered === a.id ? '1' : '0';
          const b = bubbles.current.get(a.id);
          if (b) {
            const until = Number(b.dataset.until || 0);
            const show = until > simTime;
            if (b.dataset.show !== (show ? '1' : '0')) {
              b.dataset.show = show ? '1' : '0';
              b.style.opacity = show ? '1' : '0';
              b.style.transform = show ? 'translateY(0) scale(1)' : 'translateY(6px) scale(0.92)';
            }
            if (show) {
              // keep speech bubbles inside the frame (important for 9:16 recordings)
              const half = (b.offsetWidth * k) / 2 + 10;
              let shift = 0;
              if (p[0] - half < 0) shift = half - p[0];
              else if (p[0] + half > e.cssW) shift = e.cssW - half - p[0];
              b.style.translate = `${(shift / k).toFixed(1)}px 0`;
            }
          }
        }
        void key;
      }
    });
  }, [engine, recording, portrait]);

  const reg = (key: string, a: AnchorSpec) => (el: HTMLElement | null) => {
    if (el) anchors.current.set(key, { ...a, el });
    else anchors.current.delete(key);
  };

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 overflow-hidden" dir="rtl">
      {ROOM_LABELS.map((r) => (
        <div key={r.key} ref={reg('room-' + r.key, { kind: 'fixed', p: r.p })} className="absolute left-0 top-0 origin-bottom will-change-transform">
          <div className="whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wide backdrop-blur-md" style={{ color: r.color, borderColor: r.color + '40', background: 'rgba(8,12,26,.55)' }}>
            {r.text}
          </div>
        </div>
      ))}
      {WORK_DEPTS.map((d) => (
        <div key={d} ref={reg('dept-' + d, { kind: 'fixed', p: [DEPARTMENTS[d].center[0] + 1.9, 0.55, DEPARTMENTS[d].center[1] + 2.45] })} className="absolute left-0 top-0 origin-bottom will-change-transform">
          <DeptLabel dept={d} />
        </div>
      ))}
      {AGENTS.map((a) => (
        <div key={a.id} ref={reg('agent-' + a.id, { kind: 'agent', id: a.id })} className="group absolute left-0 top-0 origin-bottom will-change-transform">
          <AgentTag id={a.id} bubbleRef={(el) => (el ? bubbles.current.set(a.id, el) : bubbles.current.delete(a.id))} />
        </div>
      ))}
    </div>
  );
}

function DeptLabel({ dept }: { dept: DeptId }) {
  const D = DEPARTMENTS[dept];
  const busy = useStore((s) => AGENTS.filter((a) => a.dept === dept && s.agents[a.id]?.status === 'working').length);
  return (
    <div className="flex items-center gap-2 whitespace-nowrap rounded-2xl border px-3.5 py-1.5 shadow-lg backdrop-blur-md transition-all" style={{ borderColor: D.color + '66', background: `linear-gradient(180deg, rgba(10,14,30,.82), rgba(10,14,30,.6))`, boxShadow: busy ? `0 0 24px ${D.color}55` : undefined }}>
      <span className="font-display text-xs font-bold" style={{ color: D.color }}>
        {D.icon}
      </span>
      <span className="text-[13px] font-bold text-white">{D.name}</span>
      {busy > 0 && (
        <span className="rounded-full px-1.5 py-px text-[10px] font-bold" style={{ background: D.color, color: '#06111f' }}>
          {busy} يعمل
        </span>
      )}
    </div>
  );
}

function AgentTag({ id, bubbleRef }: { id: string; bubbleRef: (el: HTMLElement | null) => void }) {
  const a = AGENT_BY_ID[id];
  const D = DEPARTMENTS[a.dept];
  const { status, activity, bubble, selected, taskTitle } = useStore((s) => {
    const r = s.agents[id];
    const task = r.taskId ? s.tasks.find((t) => t.id === r.taskId) : null;
    return { status: r.status, activity: Math.round(r.activity * 50) / 50, bubble: r.bubble, selected: s.selected === id, taskTitle: task?.title };
  });
  const sc = STATUS_COLOR[status];
  const active = status === 'working' || status === 'thinking' || status === 'waiting' || status === 'talking';
  return (
    <div className="flex flex-col items-center">
      {/* speech bubble */}
      <div ref={bubbleRef} data-until={bubble?.until ?? 0} className="mb-1.5 max-w-[240px] transition-all duration-300 ease-out" style={{ opacity: 0, transform: 'translateY(6px) scale(.92)' }}>
        {bubble && (
          <div
            className={cx(
              'relative rounded-2xl px-3 py-2 text-center text-[12.5px] font-semibold leading-snug shadow-xl',
              bubble.kind === 'think' ? 'border border-amber-300/40 bg-[#1b1608]/90 text-amber-100' : bubble.kind === 'done' ? 'border border-emerald-300/40 bg-[#062018]/92 text-emerald-100' : bubble.kind === 'alert' ? 'border border-red-400/50 bg-[#2a0b0b]/92 text-red-100' : 'border border-white/15 bg-white/95 text-slate-900',
            )}
          >
            {bubble.kind === 'think' && (
              <span className="me-1.5 inline-flex gap-0.5 align-middle text-amber-300">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </span>
            )}
            {bubble.text}
            <span className={cx('absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45', bubble.kind === 'say' ? 'bg-white/95' : bubble.kind === 'think' ? 'bg-[#1b1608]' : bubble.kind === 'done' ? 'bg-[#062018]' : 'bg-[#2a0b0b]')} />
          </div>
        )}
      </div>
      {/* name tag */}
      <button
        onClick={() => selectAgent(id)}
        className={cx(
          'pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold shadow-md backdrop-blur-md transition-all',
          selected ? 'scale-110' : '',
        )}
        style={{
          borderColor: selected ? '#fff' : D.color + (active ? 'aa' : '55'),
          background: selected ? D.color : 'rgba(8,12,26,.72)',
          color: selected ? '#06111f' : '#f1f5f9',
          boxShadow: active ? `0 0 14px ${D.color}66` : undefined,
        }}
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: selected ? '#06111f' : sc, boxShadow: `0 0 6px ${sc}` }} />
        {a.name}
        {a.kind === 'manager' && <span className="text-[9px] opacity-70">مدير</span>}
      </button>
      {(status === 'working' || selected) && (
        <div className="mt-1 w-[96px] rounded-full bg-black/40 p-[2px]">
          <div className="h-1 rounded-full transition-[width] duration-300" style={{ width: `${Math.max(6, activity * 100)}%`, background: D.color, boxShadow: `0 0 8px ${D.color}` }} />
        </div>
      )}
      {selected && (
        <div className="mt-1 max-w-[180px] truncate rounded-md bg-black/55 px-2 py-0.5 text-[10px] text-slate-200">
          {a.title} · {statusLabel(status, a.gender)}
          {taskTitle ? ` · ${taskTitle}` : ''}
        </div>
      )}
    </div>
  );
}
