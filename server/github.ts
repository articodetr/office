// Minimal GitHub REST client (fetch only). The token stays on the server; agents never see it.
import { config } from './config';

const G = config.github;

export class GitHubError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

export async function gh<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${G.apiUrl.replace(/\/$/, '')}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${G.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'articode-office',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new GitHubError(`تعذر الوصول إلى GitHub: ${(e as Error).message}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let j: any = null;
  try {
    j = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  if (!res.ok) {
    let msg = j?.message || `HTTP ${res.status}`;
    if (Array.isArray(j?.errors) && j.errors.length) msg += ` — ${j.errors.map((e: any) => e?.message || e?.code || JSON.stringify(e)).join('; ')}`;
    if (res.status === 401) msg = 'رمز GITHUB_TOKEN غير صالح أو منتهي';
    if (res.status === 403 && /resource not accessible/i.test(msg)) msg = 'الرمز لا يملك هذه الصلاحية على المستودع (راجع صلاحيات Fine-grained token)';
    throw new GitHubError(msg, res.status);
  }
  return j as T;
}

const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');
const R = (repo: string) => `/repos/${repo}`;

// ------------------------------------------------------------------ account + repos

let me: { login: string } | null = null;
export async function whoami() {
  if (!me) me = await gh<{ login: string }>('GET', '/user');
  return me;
}
export const cachedLogin = () => me?.login ?? '';

const repoCache = new Map<string, { default_branch: string; private: boolean; html_url: string; description: string | null }>();
export async function repoInfo(repo: string) {
  if (!repoCache.has(repo)) repoCache.set(repo, await gh('GET', R(repo)));
  return repoCache.get(repo)!;
}

// ------------------------------------------------------------------ reading

export async function listTree(repo: string, ref: string, prefix = '') {
  const t = await gh<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>('GET', `${R(repo)}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  const pre = prefix.replace(/^\/+|\/+$/g, '');
  const items = t.tree.filter((e) => e.type === 'blob' && (!pre || e.path === pre || e.path.startsWith(pre + '/')));
  return { items, truncated: t.truncated };
}

export async function readFile(repo: string, path: string, ref: string) {
  const j = await gh<any>('GET', `${R(repo)}/contents/${enc(path)}?ref=${encodeURIComponent(ref)}`);
  if (Array.isArray(j)) return { dir: j.map((e: any) => `${e.type === 'dir' ? '📁' : '📄'} ${e.path}`) };
  if (j.type !== 'file') throw new GitHubError(`${path} ليس ملفاً`);
  if (j.encoding === 'base64' && typeof j.content === 'string') return { text: Buffer.from(j.content, 'base64').toString('utf8'), sha: j.sha as string };
  if (j.download_url) {
    const r = await fetch(j.download_url, { headers: { Authorization: `Bearer ${G.token}` } });
    return { text: await r.text(), sha: j.sha as string };
  }
  throw new GitHubError(`لا يمكن قراءة ${path} (حجمه كبير جداً)`);
}

export async function searchCode(repo: string, query: string) {
  const q = encodeURIComponent(`${query} repo:${repo}`);
  const j = await gh<{ total_count: number; items: { path: string }[] }>('GET', `/search/code?q=${q}&per_page=25`);
  return { total: j.total_count, paths: j.items.map((i) => i.path) };
}

export async function listIssues(repo: string, state: 'open' | 'closed' | 'all') {
  return gh<any[]>('GET', `${R(repo)}/issues?state=${state}&per_page=30&sort=updated`);
}

export async function getIssue(repo: string, n: number) {
  const [issue, comments] = await Promise.all([gh<any>('GET', `${R(repo)}/issues/${n}`), gh<any[]>('GET', `${R(repo)}/issues/${n}/comments?per_page=50`)]);
  let files: any[] | null = null;
  if (issue.pull_request) files = await gh<any[]>('GET', `${R(repo)}/pulls/${n}/files?per_page=100`);
  return { issue, comments, files };
}

// ------------------------------------------------------------------ writing

export async function branchSha(repo: string, branch: string) {
  const j = await gh<{ object: { sha: string } }>('GET', `${R(repo)}/git/ref/heads/${enc(branch)}`);
  return j.object.sha;
}

export async function createBranch(repo: string, branch: string, fromSha: string) {
  await gh('POST', `${R(repo)}/git/refs`, { ref: `refs/heads/${branch}`, sha: fromSha });
}

/** One atomic commit with several file changes (Git Data API). Only ever called for the agent's own branch. */
export async function commitFiles(
  repo: string,
  branch: string,
  parentSha: string,
  message: string,
  files: { path: string; content: string }[],
  remove: string[],
  author: { name: string; email: string },
) {
  const parent = await gh<{ tree: { sha: string } }>('GET', `${R(repo)}/git/commits/${parentSha}`);
  const tree = await gh<{ sha: string }>('POST', `${R(repo)}/git/trees`, {
    base_tree: parent.tree.sha,
    tree: [
      ...files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })),
      ...remove.map((p) => ({ path: p, mode: '100644', type: 'blob', sha: null })),
    ],
  });
  const commit = await gh<{ sha: string; html_url: string }>('POST', `${R(repo)}/git/commits`, {
    message,
    tree: tree.sha,
    parents: [parentSha],
    author: { ...author, date: new Date().toISOString() },
  });
  await gh('PATCH', `${R(repo)}/git/refs/heads/${enc(branch)}`, { sha: commit.sha, force: false });
  return commit;
}

export async function openPullRequest(repo: string, head: string, base: string, title: string, body: string, draft: boolean) {
  return gh<{ number: number; html_url: string; title: string }>('POST', `${R(repo)}/pulls`, { title, head, base, body, draft });
}

export async function comment(repo: string, n: number, body: string) {
  return gh<{ html_url: string; id: number }>('POST', `${R(repo)}/issues/${n}/comments`, { body });
}

export async function createIssue(repo: string, title: string, body: string, labels: string[]) {
  return gh<{ number: number; html_url: string }>('POST', `${R(repo)}/issues`, { title, body, labels });
}

export async function review(repo: string, n: number, event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT', body: string) {
  try {
    return await gh<{ html_url: string }>('POST', `${R(repo)}/pulls/${n}/reviews`, { event, body });
  } catch (e) {
    // GitHub refuses approving / requesting changes on a PR opened by the same account: fall back to a comment review.
    if (event !== 'COMMENT' && e instanceof GitHubError && e.status === 422) return gh<{ html_url: string }>('POST', `${R(repo)}/pulls/${n}/reviews`, { event: 'COMMENT', body });
    throw e;
  }
}

export async function mergePullRequest(repo: string, n: number, title: string) {
  return gh<{ merged: boolean; sha: string; message: string }>('PUT', `${R(repo)}/pulls/${n}/merge`, { merge_method: G.mergeMethod, commit_title: `${title} (#${n})` });
}

export async function react(repo: string, target: { issue?: number; comment?: number }, content: 'eyes' | 'rocket' | '+1') {
  const p = target.comment ? `${R(repo)}/issues/comments/${target.comment}/reactions` : `${R(repo)}/issues/${target.issue}/reactions`;
  await gh('POST', p, { content }).catch(() => {});
}
