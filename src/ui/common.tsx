import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AGENT_BY_ID, STATUS_COLOR, statusLabel, type AgentStatus } from '../data/agents';
import { DEPARTMENTS } from '../data/departments';
import { aiLabel, useStore } from '../sim/store';
import type { Mode } from '../sim/types';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Avatar({ id, size = 36, ring = true, className = '' }: { id: string; size?: number; ring?: boolean; className?: string }) {
  const a = AGENT_BY_ID[id];
  if (!a) return null;
  const color = DEPARTMENTS[a.dept].color;
  const human = a.kind === 'human';
  return (
    <div
      className={cx('relative shrink-0 grid place-items-center rounded-full font-bold text-white', className)}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `radial-gradient(circle at 30% 25%, ${a.look.skin}, ${shade(a.look.skin, -0.35)})`,
        boxShadow: ring ? `0 0 0 2px ${color}, 0 0 14px ${color}55` : undefined,
      }}
    >
      <span style={{ textShadow: '0 1px 2px rgba(0,0,0,.45)' }}>{human ? '★' : a.name[0]}</span>
      {!human && (
        <span
          className="absolute -bottom-0.5 -end-0.5 grid place-items-center rounded-full text-[8px] font-black"
          style={{ width: size * 0.38, height: size * 0.38, minWidth: 13, minHeight: 13, background: color, color: '#06111f', fontSize: Math.max(7, size * 0.2) }}
        >
          AI
        </span>
      )}
    </div>
  );
}

export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amt < 0 ? v * amt : (255 - v) * amt))));
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

export function StatusPill({ status, gender, small }: { status: AgentStatus; gender: 'm' | 'f'; small?: boolean }) {
  const c = STATUS_COLOR[status];
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full font-semibold', small ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs')} style={{ background: c + '22', color: c, border: `1px solid ${c}44` }}>
      <span className="relative flex h-1.5 w-1.5">
        {(status === 'working' || status === 'thinking' || status === 'waiting') && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: c }} />}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      </span>
      {statusLabel(status, gender)}
    </span>
  );
}

export function ProgressBar({ value, color = '#22d3ee', className = '', animated }: { value: number; color?: string; className?: string; animated?: boolean }) {
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-white/8', className)}>
      <div className="relative h-full rounded-full transition-[width] duration-300 ease-out" style={{ width: `${Math.round(value * 100)}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}88` }}>
        {animated && value < 1 && <div className="shimmer-bar absolute inset-0 rounded-full" />}
      </div>
    </div>
  );
}

export function ProgressRing({ value, size = 40, stroke = 4, color = '#22d3ee', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.1)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} style={{ transition: 'stroke-dashoffset .3s', filter: `drop-shadow(0 0 4px ${color})` }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function DeptChip({ dept, className = '' }: { dept: keyof typeof DEPARTMENTS; className?: string }) {
  const d = DEPARTMENTS[dept];
  return (
    <span className={cx('chip', className)} style={{ color: d.color, borderColor: d.color + '44', background: d.color + '14' }}>
      <span className="font-display text-[10px]">{d.icon}</span>
      {d.short}
    </span>
  );
}

export function SourceBadge({ source, className = '' }: { source: Mode; className?: string }) {
  const ai = useStore(aiLabel);
  return source === 'live' ? (
    <span className={cx('chip border-emerald-400/40 bg-emerald-400/10 text-emerald-300', className)}>● نتيجة حقيقية — {ai}</span>
  ) : (
    <span className={cx('chip border-amber-400/40 bg-amber-400/10 text-amber-300', className)}>◆ مثال توضيحي — محاكاة</span>
  );
}

/** Keeps children mounted during an exit animation. */
export function usePresence(show: boolean, ms = 260) {
  const [mounted, setMounted] = useState(show);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (show) {
      setMounted(true);
      setLeaving(false);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setMounted(false);
      setLeaving(false);
    }, ms);
    return () => clearTimeout(t);
  }, [show]);
  return { mounted, leaving };
}

export function useAnimatedNumber(target: number, ms = 900) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const f0 = from.current;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      const val = f0 + (target - f0) * e;
      setV(val);
      from.current = val;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

export function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}

export function agentName(id: string) {
  if (id.includes(',')) return id.split(',').map((x) => AGENT_BY_ID[x]?.name ?? x).join('، ');
  return AGENT_BY_ID[id]?.name ?? id;
}
