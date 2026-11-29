import { appLaunch } from './appLaunch';
import { bugfix } from './bugfix';
import { campaign } from './campaign';
import { ecommerce } from './ecommerce';
import type { Scenario } from './helpers';

export type { Scenario } from './helpers';
export const SCENARIOS: Scenario[] = [appLaunch, ecommerce, campaign, bugfix];
export const SCENARIO_BY_ID: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

export function matchScenario(text: string): Scenario | null {
  const t = text.toLowerCase();
  let best: Scenario | null = null;
  let score = 0;
  for (const s of SCENARIOS) {
    const n = s.keywords.filter((k) => t.includes(k.toLowerCase())).length;
    if (n > score) {
      score = n;
      best = s;
    }
  }
  return best;
}
