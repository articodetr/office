import { useEffect, useState } from 'react';
import { LuEye, LuEyeOff, LuLogOut, LuMaximize, LuMonitor, LuSettings, LuSmartphone } from 'react-icons/lu';
import { AGENT_BY_ID } from '../data/agents';
import { DEPARTMENTS } from '../data/departments';
import { toggleFullscreen } from '../sim/controller';
import { store, useStore } from '../sim/store';
import { Avatar, cx } from './common';
import { PlaybackButtons, ScenarioButtons } from './ControlDock';
import { LogoMark } from './TopBar';

export function RecordingHUD() {
  const { caption, captions, mode, title, phase, done, total, aspect } = useStore((s) => ({
    caption: s.caption,
    captions: s.ui.captions,
    mode: s.mode,
    title: s.scenarioTitle,
    phase: s.phase,
    done: s.tasks.filter((t) => t.status === 'done').length,
    total: s.tasks.length,
    aspect: s.ui.aspect,
  }));
  const portrait = aspect === '9:16';
  const progress = total ? done / total : 0;
  return (
    <div className="pointer-events-none absolute inset-0 z-30" style={{ ['--k' as string]: portrait ? 1.45 : 1 }} data-testid="recording-hud">
      {/* top bar */}
      <div className="absolute inset-x-[calc(3cqmin*var(--k))] top-[calc(3cqmin*var(--k))] flex items-start justify-between gap-[calc(2cqmin*var(--k))]">
        <div className="flex items-center gap-[calc(1.4cqmin*var(--k))] rounded-[calc(2cqmin*var(--k))] border border-white/10 bg-[#070b18]/70 px-[calc(1.8cqmin*var(--k))] py-[calc(1.1cqmin*var(--k))] backdrop-blur-md animate-slide-start">
          <LogoMark size={36} />
          <div className="leading-tight">
            <div className="font-display text-[calc(2.3cqmin*var(--k))] font-bold text-white" dir="ltr">
              Arti<span className="text-gradient">Code</span> <span className="text-[calc(1.3cqmin*var(--k))] tracking-[0.2em] text-slate-400">AI COMPANY</span>
            </div>
            <div className="text-[calc(1.55cqmin*var(--k))] text-slate-300">{title || 'المكتب الافتراضي'}</div>
          </div>
        </div>
        <div className={cx('rounded-full border px-[calc(1.6cqmin*var(--k))] py-[calc(0.8cqmin*var(--k))] text-[calc(1.5cqmin*var(--k))] font-bold backdrop-blur-md animate-slide-end', mode === 'live' ? 'border-emerald-300/40 bg-emerald-500/15 text-emerald-200' : 'border-amber-300/40 bg-amber-500/15 text-amber-200')} data-testid="hud-mode">
          {mode === 'live' ? '● ذكاء حي — نتائج حقيقية' : '◆ محاكاة توضيحية'}
        </div>
      </div>

      <CommandCard portrait={portrait} />
      <TaskTicker portrait={portrait} />

      {/* caption lower third */}
      {captions && caption && (
        <div key={caption.id} className={cx('absolute start-[calc(4cqmin*var(--k))] end-[calc(4cqmin*var(--k))] flex animate-caption', portrait ? 'bottom-[calc(13cqmin*var(--k))] justify-center text-center' : 'bottom-[calc(7cqmin*var(--k))]')} data-testid="caption">
          <div className={cx('relative rounded-[calc(2cqmin*var(--k))] border border-white/10 bg-[#070b18]/72 px-[calc(2.6cqmin*var(--k))] py-[calc(1.6cqmin*var(--k))] backdrop-blur-xl', portrait ? 'max-w-full' : 'max-w-[62cqw]')}>
            <div className="absolute inset-y-[calc(1.4cqmin*var(--k))] start-0 w-[calc(0.5cqmin*var(--k))] rounded-full bg-gradient-to-b from-cyan-300 to-violet-400" />
            <div className="text-[calc(3.4cqmin*var(--k))] font-bold leading-tight text-white">{caption.text}</div>
            {caption.sub && <div className="mt-[calc(0.5cqmin*var(--k))] text-[calc(2cqmin*var(--k))] text-slate-300">{caption.sub}</div>}
          </div>
        </div>
      )}

      {/* progress */}
      <div className="absolute inset-x-[calc(4cqmin*var(--k))] bottom-[calc(2.6cqmin*var(--k))] flex items-center gap-[calc(1.5cqmin*var(--k))]">
        <span className="whitespace-nowrap text-[calc(1.5cqmin*var(--k))] font-semibold text-slate-300">{phase}</span>
        <div className="h-[calc(0.7cqmin*var(--k))] flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-l from-cyan-300 to-violet-400 shadow-[0_0_12px_rgba(34,211,238,.6)] transition-[width] duration-700" style={{ width: `${progress * 100}%` }} />
        </div>
        {total > 0 && (
          <span className="num text-[calc(1.6cqmin*var(--k))] font-bold text-white">
            {done}/{total}
          </span>
        )}
      </div>
    </div>
  );
}

function CommandCard({ portrait }: { portrait: boolean }) {
  const { typing, lastCeo, lastEa, simTime } = useStore((s) => {
    const ceo = [...s.chat].reverse().find((m) => m.role === 'ceo');
    const ea = [...s.chat].reverse().find((m) => m.role === 'ea' && m.id !== 'welcome');
    return { typing: s.typing, lastCeo: ceo, lastEa: ea, simTime: Math.floor(s.simTime * 2) / 2 };
  });
  const showCeo = typing.length > 0 || (lastCeo && simTime - lastCeo.t < 3.5);
  const showEa = !showCeo && lastEa && simTime - lastEa.t < 4.5;
  if (!showCeo && !showEa) return null;
  const top = portrait ? 'top-[calc(13cqmin*var(--k))]' : 'top-[calc(12cqmin*var(--k))]';
  if (showCeo)
    return (
      <div className={cx('absolute inset-x-0 flex justify-center px-[calc(4cqmin*var(--k))]', top)}>
        <div className="w-full max-w-[min(720px,88cqw)] rounded-[calc(2.2cqmin*var(--k))] border border-cyan-300/30 bg-[#070b18]/80 p-[calc(1.8cqmin*var(--k))] shadow-[0_0_40px_rgba(34,211,238,.18)] backdrop-blur-xl animate-fade-up" data-testid="command-card">
          <div className="mb-[calc(0.8cqmin*var(--k))] flex items-center gap-[calc(1cqmin*var(--k))] text-[calc(1.5cqmin*var(--k))] font-bold text-cyan-200">
            <Avatar id="ceo" size={22} ring={false} /> {lastCeo?.channel === 'whatsapp' ? '📱 واتساب — ' : lastCeo?.channel === 'github' ? '🐙 GitHub — ' : ''}المدير التنفيذي ← نور (المساعدة التنفيذية)
          </div>
          <div className="text-[calc(2.4cqmin*var(--k))] font-semibold leading-snug text-white">
            {typing || lastCeo?.text}
            {typing && <span className="caret" />}
          </div>
        </div>
      </div>
    );
  return (
    <div className={cx('absolute inset-x-0 flex justify-center px-[calc(4cqmin*var(--k))]', top)}>
      <div key={lastEa!.id} className="flex max-w-[min(640px,86cqw)] items-start gap-[calc(1.2cqmin*var(--k))] rounded-[calc(2.2cqmin*var(--k))] border border-amber-300/25 bg-[#0d0b05]/75 p-[calc(1.6cqmin*var(--k))] backdrop-blur-xl animate-fade-up">
        <Avatar id="nour" size={30} />
        <div>
          <div className="text-[calc(1.4cqmin*var(--k))] font-bold text-amber-200">نور — المساعدة التنفيذية</div>
          <div className="whitespace-pre-line text-[calc(2cqmin*var(--k))] leading-snug text-white">{lastEa!.text}</div>
        </div>
      </div>
    </div>
  );
}

function TaskTicker({ portrait }: { portrait: boolean }) {
  const tasks = useStore((s) => s.tasks.filter((t) => t.status === 'in_progress').slice(0, portrait ? 3 : 4), (a, b) => a.length === b.length && a.every((t, i) => t === b[i]));
  if (!tasks.length) return null;
  return (
    <div className={cx('absolute flex flex-col gap-[calc(1cqmin*var(--k))]', portrait ? 'end-[calc(3cqmin*var(--k))] top-[calc(34cqmin*var(--k))] w-[44cqw]' : 'end-[calc(3cqmin*var(--k))] top-[calc(14cqmin*var(--k))] w-[26cqw]')} data-testid="task-ticker">
      {tasks.map((t) => {
        const D = DEPARTMENTS[t.dept];
        return (
          <div key={t.id} className="rounded-[calc(1.6cqmin*var(--k))] border bg-[#070b18]/72 p-[calc(1.2cqmin*var(--k))] backdrop-blur-md animate-slide-end" style={{ borderColor: D.color + '55' }}>
            <div className="flex items-center gap-[calc(1cqmin*var(--k))]">
              <Avatar id={t.assignee} size={22} ring={false} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[calc(1.6cqmin*var(--k))] font-bold text-white">{t.title}</div>
                <div className="text-[calc(1.3cqmin*var(--k))]" style={{ color: D.color }}>
                  {AGENT_BY_ID[t.assignee].name} · {D.short}
                </div>
              </div>
              <span className="num text-[calc(1.5cqmin*var(--k))] font-bold" style={{ color: D.color }}>
                {Math.round(t.progress * 100)}%
              </span>
            </div>
            <div className="mt-[calc(0.8cqmin*var(--k))] h-[calc(0.5cqmin*var(--k))] overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${t.progress * 100}%`, background: D.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RecordingControls() {
  const { aspect, hideUI } = useStore((s) => ({ aspect: s.ui.aspect, hideUI: s.ui.hideUI }));
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const show = () => {
      setVisible(true);
      document.body.classList.remove('hide-cursor');
      clearTimeout(t);
      t = setTimeout(() => {
        setVisible(false);
        document.body.classList.add('hide-cursor');
      }, 2600);
    };
    show();
    window.addEventListener('pointermove', show);
    window.addEventListener('keydown', show);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointermove', show);
      window.removeEventListener('keydown', show);
      document.body.classList.remove('hide-cursor');
    };
  }, []);
  const shown = visible && !hideUI;
  return (
    <div className={cx('pointer-events-none fixed inset-x-0 bottom-5 z-[55] flex justify-center transition-all duration-300', shown ? 'opacity-100' : 'translate-y-4 opacity-0')} data-testid="recording-controls">
      <div className={cx('glass-strong flex items-center gap-2.5 rounded-2xl p-2', shown && 'pointer-events-auto')}>
        <ScenarioButtons compact />
        <div className="h-8 w-px bg-white/10" />
        <PlaybackButtons />
        <div className="h-8 w-px bg-white/10" />
        <div className="flex rounded-xl border border-white/10 bg-black/25 p-0.5">
          <button onClick={() => store.ui({ aspect: '16:9' })} className={cx('flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold', aspect === '16:9' ? 'bg-white text-slate-900' : 'text-slate-300')} data-testid="aspect-16-9">
            <LuMonitor /> 16:9
          </button>
          <button onClick={() => store.ui({ aspect: '9:16' })} className={cx('flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold', aspect === '9:16' ? 'bg-white text-slate-900' : 'text-slate-300')} data-testid="aspect-9-16">
            <LuSmartphone /> 9:16
          </button>
        </div>
        <button className="btn h-10 w-10 rounded-xl p-0!" onClick={toggleFullscreen} title="ملء الشاشة (F)" aria-label="ملء الشاشة">
          <LuMaximize className="text-lg" />
        </button>
        <button className="btn h-10 w-10 rounded-xl p-0!" onClick={() => store.ui({ hideUI: !hideUI })} title="إخفاء الأدوات (H)" aria-label="إخفاء الأدوات">
          {hideUI ? <LuEye className="text-lg" /> : <LuEyeOff className="text-lg" />}
        </button>
        <button className="btn h-10 w-10 rounded-xl p-0!" onClick={() => store.ui({ settingsOpen: true })} title="الإعدادات" aria-label="الإعدادات">
          <LuSettings className="text-lg" />
        </button>
        <button className="btn h-10 rounded-xl border-red-400/30 bg-red-500/15 text-red-100" onClick={() => store.ui({ recording: false, hideUI: false, chatOpen: true })} data-testid="exit-recording">
          <LuLogOut /> خروج
        </button>
      </div>
    </div>
  );
}
