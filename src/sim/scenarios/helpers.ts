import { AGENT_BY_ID } from '../../data/agents';
import { DEPARTMENTS } from '../../data/departments';
import type { Beat, TaskDef } from '../director';
import { store } from '../store';
import type { Report, ReportSection } from '../types';

export interface Scenario {
  id: string;
  num: number;
  title: string;
  short: string;
  icon: string;
  color: string;
  command: string;
  keywords: string[];
  tagline: string;
  beats: () => Beat[];
}

export const MANAGERS = ['ziad', 'layan', 'salma', 'fahad'];

export const say = (who: string, text: string, to?: string, dur?: number): Beat => ({ t: 'say', who, text, to, dur });
export const think = (who: string, text: string, dur?: number): Beat => ({ t: 'say', who, text, kind: 'think', dur });
export const cap = (text: string, sub?: string): Beat => ({ t: 'caption', text, sub });
export const phase = (text: string): Beat => ({ t: 'phase', text });
export const ea = (text: string): Beat => ({ t: 'ea', text });
export const wait = (dur: number): Beat => ({ t: 'wait', dur });
export const join = (...tasks: string[]): Beat => ({ t: 'join', tasks });
export const handoff = (from: string, to: string, text: string, w = true): Beat => ({ t: 'handoff', from, to, text, wait: w });

/** assign + start working immediately */
export function delegate(task: TaskDef, from: string, dur: number, note?: string): Beat[] {
  return [{ t: 'assign', task: task.id, from, note }, { t: 'work', task: task.id, dur }];
}

/** Managers send their summaries to the assistant (orbs converge on Nour). */
export function reportUp(lines: Record<string, string>): Beat[] {
  return Object.entries(lines).map(([who, text]) => handoff(who, 'nour', text, false)).flatMap((b) => [b, wait(0.45)]);
}

/** Generic demo report built from the finished tasks. */
export function demoReport(opts: {
  scenarioId: string;
  title: string;
  summary: string;
  highlights: string[];
  nextSteps: string[];
  visual: string;
}): () => Report {
  return () => {
    const tasks = store.get().tasks;
    const sections: ReportSection[] = tasks
      .filter((t) => t.output)
      .map((t) => ({
        title: t.output!.title,
        agentId: t.assignee,
        dept: t.dept,
        body: t.output!.summary,
        bullets: t.output!.bullets,
      }));
    return {
      title: opts.title,
      summary: opts.summary,
      scenarioId: opts.scenarioId,
      source: 'demo',
      highlights: opts.highlights,
      sections,
      nextSteps: opts.nextSteps,
      visual: opts.visual,
      stats: { tasks: 0, agents: 0, messages: 0, seconds: 0, approvals: 0 },
    };
  };
}

export const T = (id: string, title: string, assignee: string, output: TaskDef['output'], detail?: string): TaskDef => ({
  id,
  title,
  assignee,
  dept: AGENT_BY_ID[assignee].dept,
  output,
  detail,
});

export const deptName = (id: string) => DEPARTMENTS[AGENT_BY_ID[id].dept].short;
