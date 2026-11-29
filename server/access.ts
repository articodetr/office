// What each agent may do on GitHub — like an employee's access rights.
// Defaults follow the org chart; override per agent in github-access.json (see github-access.example.json).
import fs from 'node:fs';
import { AGENTS, AGENT_BY_ID } from '../src/data/agents';
import type { DeptId } from '../src/data/departments';
import { config } from './config';

/** read: code, issues and pull requests · comment: issues/PRs · issues: open new issues · code: commit to their own branch + open PRs · review: review PRs */
export type Capability = 'read' | 'comment' | 'issues' | 'code' | 'review';
export const CAPABILITIES: Capability[] = ['read', 'comment', 'issues', 'code', 'review'];

export interface AgentAccess {
  can: Capability[];
  /** glob patterns the agent may change (code capability) */
  paths: string[];
  /** repositories (subset of GITHUB_REPOS); empty = all of them */
  repos: string[];
}

const DESIGN_PATHS = ['design/**', 'docs/**', 'assets/**', 'public/**', '**/*.md', '**/*.css', '**/*.svg'];
const CONTENT_PATHS = ['docs/**', 'content/**', 'marketing/**', 'blog/**', '**/*.md'];

const DEFAULTS: Record<Exclude<DeptId, 'exec'>, { specialist: AgentAccess; manager: AgentAccess }> = {
  engineering: {
    specialist: { can: ['read', 'comment', 'issues', 'code'], paths: ['**'], repos: [] },
    manager: { can: ['read', 'comment', 'issues', 'code', 'review'], paths: ['**'], repos: [] },
  },
  design: {
    specialist: { can: ['read', 'comment', 'issues', 'code'], paths: DESIGN_PATHS, repos: [] },
    manager: { can: ['read', 'comment', 'issues', 'code', 'review'], paths: DESIGN_PATHS, repos: [] },
  },
  marketing: {
    specialist: { can: ['read', 'comment', 'issues', 'code'], paths: CONTENT_PATHS, repos: [] },
    manager: { can: ['read', 'comment', 'issues', 'code', 'review'], paths: CONTENT_PATHS, repos: [] },
  },
  sales: {
    specialist: { can: ['read', 'comment', 'issues'], paths: [], repos: [] },
    manager: { can: ['read', 'comment', 'issues'], paths: [], repos: [] },
  },
};

/** Never writable, whatever the configuration says (CI secrets, credentials, the repo's git internals). */
const FORBIDDEN = [/^\.github\/workflows\//i, /^\.git\//, /(^|\/)\.env(\.|$)/i, /(^|\/)id_(rsa|ed25519)/i, /\.(pem|key|p12|pfx)$/i];

function defaultFor(id: string): AgentAccess {
  const a = AGENT_BY_ID[id];
  if (!a || a.dept === 'exec' || (a.kind !== 'manager' && a.kind !== 'specialist')) return { can: [], paths: [], repos: [] };
  const d = DEFAULTS[a.dept][a.kind];
  return { can: [...d.can], paths: [...d.paths], repos: [] };
}

let overrides: Record<string, Partial<AgentAccess>> = {};
let loadError = '';
try {
  if (fs.existsSync(config.github.accessFile)) {
    const j = JSON.parse(fs.readFileSync(config.github.accessFile, 'utf8'));
    overrides = j?.agents ?? j ?? {};
  }
} catch (e) {
  loadError = `تعذر قراءة ${config.github.accessFile}: ${(e as Error).message}`;
}
export const accessLoadError = () => loadError;

export function accessOf(agentId: string): AgentAccess {
  const base = defaultFor(agentId);
  const o = overrides[agentId];
  const kind = AGENT_BY_ID[agentId]?.kind;
  if (!o || typeof o !== 'object' || (kind !== 'manager' && kind !== 'specialist')) return base;
  return {
    can: Array.isArray(o.can) ? o.can.filter((c): c is Capability => CAPABILITIES.includes(c as Capability)) : base.can,
    paths: Array.isArray(o.paths) ? o.paths.map(String) : base.paths,
    repos: Array.isArray(o.repos) ? o.repos.map(String).filter((r) => config.github.repos.includes(r)) : base.repos,
  };
}

export const can = (agentId: string, c: Capability) => accessOf(agentId).can.includes(c);

/** Repositories this agent may see (never outside GITHUB_REPOS). */
export function reposOf(agentId: string) {
  const a = accessOf(agentId);
  if (!a.can.includes('read')) return [];
  return a.repos.length ? config.github.repos.filter((r) => a.repos.includes(r)) : [...config.github.repos];
}

// ------------------------------------------------------------------ paths

function globToRegExp(glob: string) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** Normalises a repo path and rejects anything that could escape the repository. */
export function cleanPath(p: string) {
  const s = String(p ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.?\/+/, '');
  if (!s || s.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) return null;
  return s;
}

/** null when allowed, otherwise the reason (in Arabic, shown to the agent and in the logs). */
export function writeDenied(agentId: string, path: string): string | null {
  const p = cleanPath(path);
  if (!p) return `مسار غير صالح: ${path}`;
  if (!can(agentId, 'code')) return 'لا تملك صلاحية تعديل الملفات في المستودع';
  if (FORBIDDEN.some((r) => r.test(p))) return `المسار ${p} محمي ولا يُسمح لأي وكيل بتعديله (ملفات CI أو أسرار)`;
  const { paths } = accessOf(agentId);
  if (!paths.some((g) => globToRegExp(g).test(p))) return `المسار ${p} خارج صلاحياتك. المسموح لك: ${paths.join('، ') || 'لا شيء'}`;
  return null;
}

// ------------------------------------------------------------------ descriptions (planner + UI)

const CAP_AR: Record<Capability, string> = { read: 'قراءة', comment: 'تعليقات', issues: 'فتح Issues', code: 'تعديل الكود وفتح PR', review: 'مراجعة PR' };

export function describeAccess(agentId: string) {
  const a = accessOf(agentId);
  if (!a.can.length) return 'بلا صلاحيات';
  const parts = a.can.map((c) => CAP_AR[c]);
  if (a.can.includes('code')) parts.push(`المسارات: ${a.paths.includes('**') ? 'كل المستودع' : a.paths.join('، ')}`);
  if (a.repos.length) parts.push(`المستودعات: ${a.repos.join('، ')}`);
  return parts.join(' · ');
}

export function accessTable() {
  return AGENTS.filter((a) => a.kind === 'manager' || a.kind === 'specialist').map((a) => ({ id: a.id, name: a.name, ...accessOf(a.id) }));
}
