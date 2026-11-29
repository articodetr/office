import { useRef, useSyncExternalStore } from 'react';
import { AGENTS, type AgentStatus } from '../data/agents';
import type { AgentRuntime, LiveConfig, ServerState, SimState, UiState } from './types';

type Listener = () => void;

const LS_KEY = 'articode.live.v1';

function loadLive(): LiveConfig {
  const base: LiveConfig = { apiKey: '', model: 'gpt-4o-mini', remember: false, baseUrl: 'https://api.openai.com/v1' };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ...base, ...JSON.parse(raw), remember: true };
  } catch {
    /* storage unavailable */
  }
  return base;
}

export function saveLive(cfg: LiveConfig) {
  try {
    if (cfg.remember) localStorage.setItem(LS_KEY, JSON.stringify({ apiKey: cfg.apiKey, model: cfg.model, baseUrl: cfg.baseUrl }));
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* storage unavailable */
  }
}

const SRV_KEY = 'articode.server.v1';

function loadServer(): ServerState {
  let url = '';
  let token = '';
  try {
    const saved = JSON.parse(localStorage.getItem(SRV_KEY) || '{}');
    url = saved.url || '';
    token = saved.token || '';
  } catch {
    /* storage unavailable */
  }
  try {
    // the server prints a link like http://localhost:8787/?token=... ; remember it and clean the address bar
    const q = new URLSearchParams(location.search);
    const t = q.get('token');
    if (t) {
      token = t;
      saveServer({ url, token });
      q.delete('token');
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    }
    if (q.get('server')) url = q.get('server')!;
  } catch {
    /* not in a browser */
  }
  return { status: 'unknown', url, token, openai: false, model: '', provider: '', whatsapp: { enabled: false, number: '', signed: false }, github: { enabled: false, login: '', repos: [], merge: 'approval', team: {} }, runId: null };
}

export function saveServer(s: { url: string; token: string }) {
  try {
    localStorage.setItem(SRV_KEY, JSON.stringify({ url: s.url, token: s.token }));
  } catch {
    /* storage unavailable */
  }
}

export function freshAgents(): Record<string, AgentRuntime> {
  return Object.fromEntries(AGENTS.map((a) => [a.id, { status: 'idle' as AgentStatus, taskId: null, activity: 0, bubble: null, log: [] }]));
}

const defaultUi: UiState = {
  recording: false,
  aspect: '16:9',
  hideUI: false,
  autoFocus: true,
  autoApprove: false,
  captions: true,
  sidePanel: 'tasks',
  chatOpen: true,
  settingsOpen: false,
  reportOpen: false,
  quality: 'high',
  archiveOpen: false,
  viewer: null,
};

function initial(): SimState {
  return {
    mode: 'demo',
    runState: 'idle',
    speed: 1,
    simTime: 0,
    scenarioId: null,
    scenarioTitle: '',
    phase: 'بانتظار أمر من المدير التنفيذي',
    caption: null,
    agents: freshAgents(),
    tasks: [],
    messages: [],
    chat: [
      {
        id: 'welcome',
        role: 'ea',
        text: 'مرحباً، أنا نور مساعدتك التنفيذية. اكتب أمراً أو اختر أحد السيناريوهات الجاهزة وسأوزّع العمل على فريق ArtiCode.',
        t: 0,
        source: 'demo',
      },
    ],
    typing: '',
    eaTyping: false,
    approvals: [],
    report: null,
    focus: null,
    selected: null,
    alert: false,
    ui: { ...defaultUi },
    live: loadLive(),
    liveBusy: false,
    error: null,
    server: loadServer(),
  };
}

let state: SimState = initial();
const listeners = new Set<Listener>();
let scheduled = false;

function notify() {
  scheduled = false;
  for (const l of listeners) l();
}

export const store = {
  get: () => state,
  set(patch: Partial<SimState> | ((s: SimState) => Partial<SimState>)) {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(notify);
    }
  },
  ui(patch: Partial<UiState>) {
    store.set((s) => ({ ui: { ...s.ui, ...patch } }));
  },
  agent(id: string, patch: Partial<AgentRuntime> | ((a: AgentRuntime) => Partial<AgentRuntime>)) {
    store.set((s) => {
      const cur = s.agents[id];
      if (!cur) return {};
      const p = typeof patch === 'function' ? patch(cur) : patch;
      return { agents: { ...s.agents, [id]: { ...cur, ...p } } };
    });
  },
  /** Reset the simulation part of the state, keeping UI + live settings. */
  resetSim(keepChat = false) {
    const fresh = initial();
    store.set((s) => ({
      ...fresh,
      chat: keepChat ? s.chat : fresh.chat,
      ui: { ...s.ui, reportOpen: false },
      live: s.live,
      server: { ...s.server, runId: null },
      mode: s.mode,
      speed: s.speed,
      selected: s.selected,
    }));
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function shallowEqual(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.is((a as any)[k], (b as any)[k])) return false;
  return true;
}

/** Subscribe a component to a derived slice of the store. */
/** Name + model of the AI behind live results: the server's provider when connected, otherwise OpenAI from the browser. */
export const aiLabel = (s: SimState) => (s.server.status === 'online' ? s.server.provider || 'OpenAI' : 'OpenAI');
export const aiModel = (s: SimState) => (s.server.status === 'online' ? s.server.model : s.live.model);

export function useStore<T>(sel: (s: SimState) => T, eq: (a: T, b: T) => boolean = shallowEqual): T {
  const ref = useRef<{ s: SimState; v: T } | null>(null);
  const get = () => {
    const s = store.get();
    const r = ref.current;
    if (r && r.s === s) return r.v;
    const v = sel(s);
    if (r && eq(r.v, v)) {
      r.s = s;
      return r.v;
    }
    ref.current = { s, v };
    return v;
  };
  return useSyncExternalStore(store.subscribe, get, get);
}

let idCounter = 0;
export const uid = (p = 'id') => `${p}-${(++idCounter).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
