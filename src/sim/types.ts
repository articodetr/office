import type { AgentStatus } from '../data/agents';
import type { DeptId } from '../data/departments';

export type Mode = 'demo' | 'live';
export type Channel = 'web' | 'whatsapp' | 'github';
export type RunState = 'idle' | 'running' | 'paused' | 'finished';
export type Aspect = '16:9' | '9:16';

export interface LogEntry {
  t: number;
  text: string;
  kind?: 'task' | 'done' | 'msg' | 'info' | 'alert';
}

export interface Bubble {
  text: string;
  until: number;
  kind: 'say' | 'think' | 'done' | 'alert';
}

export interface AgentRuntime {
  status: AgentStatus;
  taskId: string | null;
  activity: number;
  bubble: Bubble | null;
  log: LogEntry[];
}

export interface Deliverable {
  title: string;
  summary: string;
  bullets?: string[];
  /** visual block rendered in the agent panel / report */
  visual?: string;
  /** full deliverable in Markdown (real runs) */
  content?: string;
  /** saved file name on the server (real runs) */
  file?: string;
}

export type TaskStatus = 'planned' | 'assigned' | 'in_progress' | 'done' | 'blocked';

export interface Task {
  id: string;
  title: string;
  detail?: string;
  dept: DeptId;
  assignee: string;
  assignedBy: string;
  status: TaskStatus;
  progress: number;
  output?: Deliverable;
  createdAt: number;
  startedAt?: number;
  doneAt?: number;
  source: Mode;
  error?: string;
}

export interface Message {
  id: string;
  from: string;
  to: string;
  text: string;
  t: number;
  kind: 'handoff' | 'say' | 'system' | 'approval' | 'report';
  source: Mode;
}

export interface ChatMsg {
  id: string;
  role: 'ceo' | 'ea' | 'system';
  text: string;
  t: number;
  source?: Mode;
  /** where the message came from (web chat, WhatsApp or a GitHub issue) */
  channel?: Channel;
}

export interface Approval {
  id: string;
  title: string;
  details: string;
  requestedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  source: Mode;
}

export interface ReportSection {
  title: string;
  agentId?: string;
  dept?: DeptId;
  body: string;
  bullets?: string[];
  content?: string;
  file?: string;
}

export interface Report {
  title: string;
  summary: string;
  scenarioId: string | null;
  source: Mode;
  highlights: string[];
  sections: ReportSection[];
  nextSteps: string[];
  /** id of a rich visual component (demo scenarios) */
  visual?: string;
  stats: { tasks: number; agents: number; messages: number; seconds: number; approvals: number };
  /** server run id + saved files (real runs through the server) */
  runId?: string;
  files?: string[];
  /** pull requests the agents opened on GitHub (real runs) */
  links?: { label: string; url: string; state?: 'open' | 'merged' | 'merge_failed'; agentId?: string }[];
}

export interface Caption {
  text: string;
  sub?: string;
  id: number;
}

export interface Focus {
  agentId: string;
  seq: number;
}

export interface UiState {
  recording: boolean;
  aspect: Aspect;
  hideUI: boolean;
  autoFocus: boolean;
  autoApprove: boolean;
  captions: boolean;
  sidePanel: 'tasks' | 'comms' | 'log';
  chatOpen: boolean;
  settingsOpen: boolean;
  reportOpen: boolean;
  quality: 'high' | 'balanced';
  archiveOpen: boolean;
  viewer: { title: string; content: string; file?: string; runId?: string } | null;
}

export interface LiveConfig {
  apiKey: string;
  model: string;
  remember: boolean;
  baseUrl: string;
}

export interface ServerState {
  status: 'unknown' | 'offline' | 'online' | 'unauthorized';
  url: string;
  token: string;
  openai: boolean;
  model: string;
  /** AI provider used by the server (OpenAI, DeepSeek…) */
  provider: string;
  whatsapp: { enabled: boolean; number: string; signed: boolean };
  github: { enabled: boolean; login: string; repos: string[]; merge: 'approval' | 'never'; team: Record<string, string> };
  /** id of the server run currently shown in the office */
  runId: string | null;
}

export interface SimState {
  mode: Mode;
  runState: RunState;
  speed: number;
  simTime: number;
  scenarioId: string | null;
  scenarioTitle: string;
  phase: string;
  caption: Caption | null;
  agents: Record<string, AgentRuntime>;
  tasks: Task[];
  messages: Message[];
  chat: ChatMsg[];
  /** text currently being "typed" by the CEO in the chat box (scripted) */
  typing: string;
  eaTyping: boolean;
  approvals: Approval[];
  report: Report | null;
  focus: Focus | null;
  selected: string | null;
  alert: boolean;
  ui: UiState;
  live: LiveConfig;
  liveBusy: boolean;
  error: string | null;
  server: ServerState;
}
