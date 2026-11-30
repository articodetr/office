import { LuCrosshair, LuLandmark, LuPause, LuPlay, LuRotateCcw, LuScanEye } from 'react-icons/lu';
import { district, overview, restart, setSpeed, startScenario, togglePause } from '../sim/controller';
import { SCENE } from '../sim/scene';
import { SCENARIOS } from '../sim/scenarios';
import { store, useStore } from '../sim/store';
import { cx } from './common';

export const SPEEDS = [0.5, 1, 1.5, 2, 3];

export function ScenarioButtons({ compact = false }: { compact?: boolean }) {
  const { scenarioId, mode } = useStore((s) => ({ scenarioId: s.scenarioId, mode: s.mode }));
  return (
    <div className="flex gap-1.5">
      {SCENARIOS.map((s) => {
        const active = scenarioId === s.id && mode === 'demo';
        return (
          <button
            key={s.id}
            onClick={() => startScenario(s.id)}
            title={s.tagline}
            data-testid={`scenario-${s.id}`}
            className={cx('group flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-start transition', active ? 'bg-white/12' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.08]')}
            style={{ borderColor: active ? s.color : undefined, boxShadow: active ? `0 0 18px ${s.color}44` : undefined }}
          >
            <span className="grid h-7 w-7 place-items-center rounded-lg text-sm" style={{ background: s.color + '22' }}>
              {s.icon}
            </span>
            {!compact && (
              <span className="leading-tight">
                <span className="block text-[10px] text-slate-400">سيناريو {s.num}</span>
                <span className="block text-[12px] font-bold text-white">{s.short}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function PlaybackButtons() {
  const { runState, speed } = useStore((s) => ({ runState: s.runState, speed: s.speed }));
  const playing = runState === 'running';
  return (
    <div className="flex items-center gap-1.5">
      <button onClick={togglePause} className={cx('btn h-10 w-10 rounded-xl p-0!', playing ? '' : 'btn-primary')} aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'} data-testid="play-pause">
        {playing ? <LuPause className="text-lg" /> : <LuPlay className="-scale-x-100 text-lg" />}
      </button>
      <button onClick={restart} className="btn h-10 w-10 rounded-xl p-0!" aria-label="إعادة" data-testid="restart">
        <LuRotateCcw className="text-lg" />
      </button>
      <div className="flex rounded-xl border border-white/10 bg-black/25 p-0.5" data-testid="speed">
        {SPEEDS.map((v) => (
          <button key={v} onClick={() => setSpeed(v)} className={cx('num rounded-lg px-2 py-1.5 text-[11.5px] font-bold transition', speed === v ? 'bg-cyan-300 text-slate-950' : 'text-slate-300 hover:text-white')}>
            {v}×
          </button>
        ))}
      </div>
    </div>
  );
}

export function ControlDock() {
  const autoFocus = useStore((s) => s.ui.autoFocus);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center" data-testid="dock">
      <div className="glass pointer-events-auto flex items-center gap-3 rounded-2xl p-2 animate-fade-up">
        <ScenarioButtons />
        <div className="h-8 w-px bg-white/10" />
        <PlaybackButtons />
        <div className="h-8 w-px bg-white/10" />
        <button onClick={() => store.ui({ autoFocus: !autoFocus })} className={cx('btn h-10 rounded-xl', autoFocus && 'border-cyan-300/50 bg-cyan-300/15 text-cyan-100')} title="تتبع الكاميرا للموظف النشط" data-testid="auto-focus">
          <LuCrosshair className="text-base" /> متابعة
        </button>
        <button onClick={overview} className="btn h-10 w-10 rounded-xl p-0!" title="عرض المكتب كاملاً" aria-label="عرض المكتب كاملاً">
          <LuScanEye className="text-lg" />
        </button>
        {SCENE === 'sanaa' && (
          <button onClick={district} className="btn h-10 w-10 rounded-xl p-0!" title="جولة خارجية: باب اليمن والحي، ثم واجهة السوق، ثم المكتب (B)" aria-label="جولة خارجية: باب اليمن وواجهة السوق" data-testid="district-view">
            <LuLandmark className="text-lg" />
          </button>
        )}
      </div>
    </div>
  );
}
