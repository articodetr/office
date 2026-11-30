import { useEffect } from 'react';
import { district, overview, restart, setSpeed, startScenario, toggleFullscreen, togglePause } from '../sim/controller';
import { SCENARIOS } from '../sim/scenarios';
import { store } from '../sim/store';
import { SPEEDS } from './ControlDock';

export function useShortcuts() {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = store.get();
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (k === 'r') restart();
      else if (['1', '2', '3', '4'].includes(e.key)) startScenario(SCENARIOS[Number(e.key) - 1].id);
      else if (e.key === '+' || e.key === '=') setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(s.speed) + 1)] ?? 1);
      else if (e.key === '-' || e.key === '_') setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(s.speed) - 1)] ?? 1);
      else if (k === 'v') store.ui({ recording: !s.ui.recording, hideUI: false });
      else if (k === 'f') toggleFullscreen();
      else if (k === 'h') store.ui({ hideUI: !s.ui.hideUI });
      else if (k === 'a') store.ui({ aspect: s.ui.aspect === '16:9' ? '9:16' : '16:9' });
      else if (k === 'c') store.ui({ autoFocus: !s.ui.autoFocus });
      else if (k === 'o') overview();
      else if (k === 'b') district();
      else if (e.key === 'Escape') {
        if (s.ui.settingsOpen) store.ui({ settingsOpen: false });
        else if (s.ui.reportOpen) store.ui({ reportOpen: false });
        else if (s.selected) store.set({ selected: null });
        else if (s.ui.recording) store.ui({ recording: false, hideUI: false });
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}
