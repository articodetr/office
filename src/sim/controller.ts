// High-level actions used by the UI.
import type { OfficeEngine } from '../engine/engine';
import { liveBeats } from './live';
import { cancelServerRun, decideServerApproval, replayRun, serverReady, startServerRun } from './serverBridge';
import { SCENARIOS, SCENARIO_BY_ID, matchScenario } from './scenarios';
import { store, uid } from './store';

export const app: { engine: OfficeEngine | null } = { engine: null };

let lastLive: string | null = null;

function engine() {
  if (!app.engine) throw new Error('engine not ready');
  return app.engine;
}

function resetWorld(keepChat = false) {
  const e = engine();
  e.director.stop();
  store.resetSim(keepChat);
  e.world.reset();
  e.applyOverview(false);
}

export function startScenario(id: string, opts: { skipTyping?: string } = {}) {
  const sc = SCENARIO_BY_ID[id];
  if (!sc) return;
  const e = engine();
  resetWorld(!!opts.skipTyping);
  let beats = sc.beats();
  if (opts.skipTyping) {
    // user typed their own command: show it, then run the matching prepared scenario
    const text = opts.skipTyping;
    beats = beats.filter((b) => b.t !== 'ceoType');
    store.set((s) => ({
      chat: [
        ...s.chat,
        { id: uid('c'), role: 'ceo', text, t: 0, source: 'demo' },
        { id: uid('c'), role: 'system', text: `وضع العرض: سأشغّل السيناريو المعد مسبقاً «${sc.title}». النتائج توضيحية وليست أعمالاً منفذة فعلياً.`, t: 0, source: 'demo' },
      ],
    }));
    e.world.effects.orb(() => e.world.chest('ceo'), () => e.world.anchor('nour', -0.15), '#fbbf24', 1.2, undefined, true);
  }
  store.set({ mode: 'demo' });
  e.director.load(beats, 'demo', sc.id, sc.title);
}

export function startLive(command: string) {
  const e = engine();
  lastLive = command;
  resetWorld(true);
  store.set((s) => ({
    mode: 'live',
    chat: [...s.chat, { id: uid('c'), role: 'ceo', text: command, t: 0, source: 'live' }],
  }));
  e.director.load(liveBeats(command), 'live', null, 'أمر مباشر — وضع الذكاء الحي');
}

export function sendCommand(text: string) {
  const t = text.trim();
  if (!t) return;
  const s = store.get();
  if (s.runState === 'running' && !confirmInterrupt()) return;
  if (s.mode === 'live' && serverReady()) {
    // real task executed on the ArtiCode server (keys stay on the server, WhatsApp gets the updates)
    startServerRun(t).catch((e) =>
      store.set((st) => ({ chat: [...st.chat, { id: uid('c'), role: 'system', text: `تعذر بدء المهمة على الخادم: ${e.message}`, t: st.simTime, source: 'live' }] })),
    );
    return;
  }
  if (s.mode === 'live') {
    if (!s.live.apiKey) {
      store.set((st) => ({
        chat: [...st.chat, { id: uid('c'), role: 'system', text: 'لتشغيل وضع الذكاء الحي شغّل خادم ArtiCode (npm start) أو أدخل مفتاح OpenAI API من الإعدادات.', t: st.simTime, source: 'live' }],
      }));
      store.ui({ settingsOpen: true });
      return;
    }
    startLive(t);
    return;
  }
  const sc = matchScenario(t);
  if (sc) startScenario(sc.id, { skipTyping: t });
  else
    store.set((st) => ({
      chat: [
        ...st.chat,
        { id: uid('c'), role: 'ceo', text: t, t: st.simTime, source: 'demo' },
        {
          id: uid('c'),
          role: 'ea',
          text: `في وضع العرض أستطيع تشغيل أحد السيناريوهات الأربعة المعدة مسبقاً: ${SCENARIOS.map((x) => `«${x.title}»`).join('، ')}. لتنفيذ هذا الأمر فعلياً فعّل «وضع الذكاء الحي».`,
          t: st.simTime,
          source: 'demo',
        },
      ],
    }));
}

function confirmInterrupt() {
  return true;
}

export function togglePause() {
  const s = store.get();
  if (s.runState === 'running') store.set({ runState: 'paused' });
  else if (s.runState === 'paused') store.set({ runState: 'running' });
  else if (s.runState === 'idle' || s.runState === 'finished') restart();
}

export function restart() {
  const s = store.get();
  if (s.server.runId) {
    replayRun(s.server.runId).catch(() => {});
    return;
  }
  if (s.mode === 'live' && lastLive) startLive(lastLive);
  else startScenario(s.scenarioId ?? SCENARIOS[0].id);
}

export function stopAll() {
  resetWorld(false);
}

export function setSpeed(v: number) {
  store.set({ speed: v });
}

export function resolveApproval(id: string, decision: 'approved' | 'rejected') {
  const runId = store.get().server.runId;
  if (runId) {
    // the server decides; its event updates the office (and WhatsApp) for everyone
    decideServerApproval(runId, decision).catch((e) =>
      store.set((st) => ({ chat: [...st.chat, { id: uid('c'), role: 'system', text: `تعذر إرسال القرار: ${e.message}`, t: st.simTime, source: 'live' }] })),
    );
    return;
  }
  engine().director.resolveApproval(id, decision);
}

export function cancelRun() {
  const runId = store.get().server.runId;
  if (runId) cancelServerRun(runId).catch(() => {});
  else stopAll();
}

export function selectAgent(id: string | null) {
  store.set({ selected: id });
  if (id) engine().focusOnAgent(id, 8);
}

export function overview() {
  engine().applyOverview(false);
}

/** Steps through the outside views of the Sana'a world: Bab Al-Yemen and the district, the souq facade, back to the office. */
export function district() {
  const e = engine();
  e.applyView(e.view === 'office' ? 'district' : e.view === 'district' ? 'street' : 'office');
}

export function setMode(mode: 'demo' | 'live') {
  const s = store.get();
  if (s.mode === mode) return;
  if (s.runState === 'running' || s.runState === 'paused') resetWorld(true);
  store.set((st) => ({
    mode,
    chat: [
      ...st.chat,
      {
        id: uid('c'),
        role: 'system',
        text:
          mode === 'live'
            ? 'تم التبديل إلى وضع الذكاء الحي: الأوامر تُحلل وتُنفذ فعلياً عبر OpenAI وتظهر نتائجها كنتائج حقيقية.'
            : 'تم التبديل إلى وضع العرض: محاكاة محلية معدة مسبقاً للتصوير، ونتائجها توضيحية.',
        t: st.simTime,
        source: mode,
      },
    ],
  }));
}

export async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    /* fullscreen not allowed */
  }
}
