// Which world the office is shown in. Decided once per page load: `?engine=classic|sanaa` in the address wins,
// then the choice saved from Settings, then the Bab Al-Yemen world.
import type { SceneKind } from '../engine/engine';

const KEY = 'articode.scene.v1';
const valid = (v: string | null): v is SceneKind => v === 'sanaa' || v === 'classic';

function detect(): SceneKind {
  try {
    const q = new URLSearchParams(location.search).get('engine');
    if (valid(q)) return q;
    const saved = localStorage.getItem(KEY);
    if (valid(saved)) return saved;
  } catch {
    /* not in a browser, or storage unavailable */
  }
  return 'sanaa';
}

export const SCENE: SceneKind = detect();

/** Saves the choice and reloads: the two worlds use different renderers on the same canvas. */
export function setScene(kind: SceneKind) {
  try {
    localStorage.setItem(KEY, kind);
  } catch {
    /* storage unavailable: fall back to the address */
  }
  const u = new URL(location.href);
  u.searchParams.set('engine', kind);
  location.href = u.toString();
}
