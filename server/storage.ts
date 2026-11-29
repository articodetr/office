// Runs are stored as plain files: data/runs/<id>/run.json + one Markdown file per deliverable.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config';
import type { Run } from './types';

const runsDir = path.join(config.dataDir, 'runs');
fs.mkdirSync(runsDir, { recursive: true });

const cache = new Map<string, Run>();

export function runDir(id: string) {
  if (!/^[\w-]+$/.test(id)) throw new Error('bad run id');
  return path.join(runsDir, id);
}

export function saveRun(run: Run) {
  cache.set(run.id, run);
  const dir = runDir(run.id);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, 'run.json.tmp');
  fs.writeFileSync(tmp, JSON.stringify(run, null, 1));
  fs.renameSync(tmp, path.join(dir, 'run.json'));
}

export function loadRun(id: string): Run | null {
  if (cache.has(id)) return cache.get(id)!;
  try {
    const r = JSON.parse(fs.readFileSync(path.join(runDir(id), 'run.json'), 'utf8')) as Run;
    cache.set(id, r);
    return r;
  } catch {
    return null;
  }
}

export function listRuns(): Run[] {
  const ids = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((d) => /^[\w-]+$/.test(d)) : [];
  return ids
    .map((id) => loadRun(id))
    .filter((r): r is Run => !!r)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function writeFile(id: string, name: string, content: string) {
  if (!/^[\w.-]+$/.test(name)) throw new Error('bad file name');
  fs.writeFileSync(path.join(runDir(id), name), content);
}

export function readFile(id: string, name: string): string | null {
  if (!/^[\w.-]+$/.test(name)) return null;
  const p = path.join(runDir(id), name);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

/** Runs that were interrupted by a server restart are marked as failed. */
export function recoverInterrupted() {
  for (const r of listRuns()) {
    if (!['completed', 'failed', 'cancelled'].includes(r.status)) {
      r.status = 'failed';
      r.error = 'توقف الخادم أثناء التنفيذ';
      r.updatedAt = Date.now();
      saveRun(r);
    }
  }
}
