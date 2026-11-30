import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { OfficeEngine } from '../engine/engine';
import { app } from '../sim/controller';
import { SCENE } from '../sim/scene';
import { connectServer } from '../sim/serverBridge';
import { store, useStore } from '../sim/store';
import { SceneOverlay } from './SceneOverlay';

function fit(aspect: number, W: number, H: number) {
  if (W / H > aspect) return { w: Math.round(H * aspect), h: H };
  return { w: W, h: Math.round(W / aspect) };
}

export function Stage({ children }: { children?: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<OfficeEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scene, setScene] = useState(SCENE);
  const { recording, aspect, quality, alert, hideCursor } = useStore((s) => ({
    recording: s.ui.recording,
    aspect: s.ui.aspect,
    quality: s.ui.quality,
    alert: s.alert,
    hideCursor: s.ui.recording && s.ui.hideUI,
  }));
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const on = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    let e: OfficeEngine | null = null;
    try {
      try {
        e = new OfficeEngine(canvasRef.current, SCENE);
      } catch (err) {
        if (SCENE === 'classic') throw err;
        // the Sana'a world needs more from the graphics card; the classic office still runs everywhere
        console.warn('[articode] Bab Al-Yemen world could not start, falling back to the classic office', err);
        e = new OfficeEngine(canvasRef.current, 'classic');
        setScene('classic');
      }
      app.engine = e;
      (window as any).__articode = e;
      (window as any).__articodeStore = store;
      e.start();
      setEngine(e);
      connectServer(e);
    } catch (err) {
      console.error(err);
      setError(String((err as Error)?.message ?? err));
    }
    return () => {
      e?.dispose();
      app.engine = null;
    };
  }, []);

  const box = recording ? fit(aspect === '9:16' ? 9 / 16 : 16 / 9, win.w, win.h) : { w: win.w, h: win.h };

  useLayoutEffect(() => {
    engine?.setViewport(box.w, box.h);
  }, [engine, box.w, box.h, quality]);

  return (
    <div className={'fixed inset-0 grid place-items-center bg-black ' + (hideCursor ? 'hide-cursor' : '')}>
      <div
        className={'stage relative overflow-hidden ' + (scene === 'sanaa' ? 'stage-bg-sanaa' : 'stage-bg')}
        data-scene={scene}
        style={{ width: box.w, height: box.h, transition: 'width .5s cubic-bezier(.2,.8,.2,1), height .5s cubic-bezier(.2,.8,.2,1)' }}
        data-testid="stage"
      >
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" style={{ cursor: 'grab' }} data-testid="office-canvas" />
        <div className="vignette pointer-events-none absolute inset-0" />
        {alert && <div className="alert-vignette pointer-events-none absolute inset-0" />}
        <SceneOverlay engine={engine} recording={recording} portrait={recording && aspect === '9:16'} />
        {children}
        {error && (
          <div className="absolute inset-0 grid place-items-center p-8 text-center">
            <div className="glass-strong max-w-md rounded-2xl p-6">
              <div className="mb-2 text-lg font-bold text-red-300">تعذر تشغيل المشهد ثلاثي الأبعاد</div>
              <div className="text-sm text-slate-300">يحتاج المكتب الافتراضي متصفحاً يدعم WebGL2 (Chrome أو Edge أو Safari أو Firefox حديث).</div>
              <div className="mt-3 text-xs text-slate-500">{error}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
