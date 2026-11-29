import { LuFolderOpen, LuSettings, LuVideo } from 'react-icons/lu';
import { setMode } from '../sim/controller';
import { store, useStore } from '../sim/store';
import { cx, fmtClock } from './common';

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="lg-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="#0b1024" stroke="url(#lg-a)" strokeOpacity=".5" />
      <path d="M14 50 L32 12 L50 50" fill="none" stroke="url(#lg-a)" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M26 33 L21 39 L26 45 M38 33 L43 39 L38 45" fill="none" stroke="url(#lg-a)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={compact ? 30 : 38} />
      <div className="leading-tight">
        <div className="font-display text-[17px] font-bold tracking-tight text-white" dir="ltr">
          Arti<span className="text-gradient">Code</span> <span className="text-[11px] font-semibold tracking-[0.2em] text-slate-400">AI COMPANY</span>
        </div>
        {!compact && <div className="text-[11.5px] text-slate-400">المكتب الافتراضي — شركة يديرها وكلاء الذكاء الاصطناعي</div>}
      </div>
    </div>
  );
}

export function TopBar() {
  const { mode, phase, runState, simTime, title, done, total } = useStore((s) => ({
    mode: s.mode,
    phase: s.phase,
    runState: s.runState,
    simTime: Math.floor(s.simTime),
    title: s.scenarioTitle,
    done: s.tasks.filter((t) => t.status === 'done').length,
    total: s.tasks.length,
  }));
  const progress = total ? done / total : 0;
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-4 p-4" data-testid="topbar">
      <div className="glass pointer-events-auto rounded-2xl px-4 py-2.5 animate-slide-start">
        <Brand />
      </div>

      <div className="glass pointer-events-auto hidden min-w-[340px] max-w-[520px] flex-1 items-center gap-3 rounded-2xl px-4 py-2.5 lg:flex animate-fade-up">
        <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', runState === 'running' ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]' : runState === 'paused' ? 'bg-amber-400' : runState === 'finished' ? 'bg-cyan-300' : 'bg-slate-500')} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-bold text-white">{title || 'جاهز لاستقبال الأوامر'}</div>
          <div className="truncate text-[11.5px] text-slate-400">{phase}</div>
        </div>
        {total > 0 && (
          <div className="w-28">
            <div className="mb-1 flex justify-between text-[10.5px] text-slate-400">
              <span>المهام</span>
              <span className="num">
                {done}/{total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-l from-cyan-300 to-violet-400 transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        )}
        <span className="num rounded-lg bg-white/5 px-2 py-1 text-xs text-slate-300">{fmtClock(simTime)}</span>
      </div>

      <div className="glass pointer-events-auto flex items-center gap-2 rounded-2xl p-1.5 animate-slide-end">
        <ServerChips />
        <div className="flex rounded-xl bg-black/30 p-1" role="tablist" data-testid="mode-switch">
          <button onClick={() => setMode('demo')} className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-all', mode === 'demo' ? 'bg-amber-400 text-amber-950 shadow-[0_0_16px_rgba(251,191,36,.35)]' : 'text-slate-300 hover:text-white')}>
            وضع العرض
          </button>
          <button onClick={() => setMode('live')} className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-all', mode === 'live' ? 'bg-emerald-400 text-emerald-950 shadow-[0_0_16px_rgba(52,211,153,.35)]' : 'text-slate-300 hover:text-white')} data-testid="mode-live">
            الذكاء الحي
          </button>
        </div>
        <button className="btn border-red-400/30 bg-red-500/15 text-red-100 hover:bg-red-500/25" onClick={() => store.ui({ recording: true, chatOpen: false })} data-testid="enter-recording">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
          </span>
          <LuVideo className="text-base" /> وضع التصوير
        </button>
        <button className="btn px-2.5!" aria-label="الإعدادات" onClick={() => store.ui({ settingsOpen: true })} data-testid="open-settings">
          <LuSettings className="text-base" />
        </button>
      </div>
    </header>
  );
}

function ServerChips() {
  const srv = useStore((s) => s.server);
  if (srv.status !== 'online')
    return srv.status === 'unauthorized' ? (
      <button className="chip border-red-400/40 bg-red-500/10 text-red-200" onClick={() => store.ui({ settingsOpen: true })} title="رمز الدخول غير صحيح">
        ● الخادم: رمز غير صحيح
      </button>
    ) : null;
  return (
    <div className="flex items-center gap-1.5" data-testid="server-chips">
      <button className="btn h-9 gap-2 rounded-xl px-2.5 text-[12px]" onClick={() => store.ui({ archiveOpen: true })} data-testid="open-archive" title={`الخادم متصل — ${srv.model}${srv.whatsapp.enabled ? ` — واتساب ${srv.whatsapp.number}` : ''}`}>
        <span className="flex items-center gap-1 text-[11px]">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          {srv.whatsapp.enabled && (
            <span className="text-[12px]" data-testid="wa-chip">
              📱
            </span>
          )}
          {srv.github.enabled && (
            <span className="text-[12px]" data-testid="gh-chip" title={`GitHub: ${srv.github.repos.join('، ')}`}>
              🐙
            </span>
          )}
        </span>
        <LuFolderOpen className="text-base" /> المهام
      </button>
    </div>
  );
}
