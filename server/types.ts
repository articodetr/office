import type { DeptId } from '../src/data/departments';
import type { FinalSummary, WorkerOutput } from '../src/shared/ai';

export type Channel = 'web' | 'whatsapp' | 'github';

export interface PullRequestRef {
  repo: string;
  number: number;
  url: string;
  title: string;
  branch: string;
  taskId: string;
  agent: string;
  state: 'open' | 'merged' | 'merge_failed';
  error?: string;
}

/** What an agent did on GitHub while working on a task. */
export interface TaskGitHub {
  repo: string;
  branch?: string;
  commits: { sha: string; message: string; url: string; files: string[] }[];
  pullRequest?: PullRequestRef;
  comments: string[];
  issues: string[];
  denied: string[];
  actions: number;
}

/** Where a GitHub-triggered run came from (issue or PR). */
export interface GitHubOrigin {
  repo: string;
  number: number;
  url: string;
  title: string;
  by: string;
  isPull: boolean;
  agent?: string;
}

export interface RunTask {
  id: string;
  title: string;
  brief: string;
  assignee: string;
  dept: DeptId;
  after: string[];
  /** owner/repo when the task is done inside a GitHub repository */
  repo?: string;
  github?: TaskGitHub;
  status: 'planned' | 'in_progress' | 'done' | 'failed';
  output?: WorkerOutput;
  file?: string;
  startedAt?: number;
  doneAt?: number;
  error?: string;
}

export interface RunApproval {
  id: string;
  title: string;
  details: string;
  status: 'pending' | 'approved' | 'rejected';
  via?: Channel;
}

export type RunStatus = 'planning' | 'running' | 'awaiting_approval' | 'summarizing' | 'completed' | 'failed' | 'cancelled';

export interface RunEvent {
  seq: number;
  t: number;
  runId: string;
  type:
    | 'run.started'
    | 'run.planned'
    | 'task.started'
    | 'task.activity'
    | 'task.done'
    | 'task.failed'
    | 'approval.requested'
    | 'approval.resolved'
    | 'github.merged'
    | 'run.summarizing'
    | 'run.completed'
    | 'run.failed'
    | 'run.cancelled';
  [k: string]: unknown;
}

export interface Run {
  id: string;
  command: string;
  source: Channel;
  from?: string;
  status: RunStatus;
  createdAt: number;
  updatedAt: number;
  plan?: { reply: string; summary: string };
  tasks: RunTask[];
  approval?: RunApproval;
  github?: { origin?: GitHubOrigin; pullRequests: PullRequestRef[] };
  report?: FinalSummary;
  files: string[];
  events: RunEvent[];
  error?: string;
}
