// Loads .env (no dependency) and exposes the server configuration.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';

export const ROOT = process.env.ARTICODE_ROOT || process.cwd();

function loadDotEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadDotEnv(path.join(ROOT, process.env.ENV_FILE || '.env'));

const env = (k: string, d = '') => (process.env[k] ?? d).trim();
const digits = (s: string) => s.replace(/\D/g, '');

// Also trust the OS certificate store (Node >= 22.19; older versions skip this). HTTPS-inspecting
// antivirus such as Avast re-signs traffic with a root Windows trusts but Node's bundled list does not,
// which made every call to Meta and the AI provider fail with UNABLE_TO_VERIFY_LEAF_SIGNATURE.
(function trustSystemCertificates() {
  const t = tls as typeof tls & { getCACertificates?: (type: string) => string[]; setDefaultCACertificates?: (certs: string[]) => void };
  if (!t.getCACertificates || !t.setDefaultCACertificates) return;
  try {
    t.setDefaultCACertificates([...new Set([...t.getCACertificates('default'), ...t.getCACertificates('system')])]);
  } catch (e) {
    console.warn('[tls] تعذر تحميل شهادات النظام:', (e as Error).message);
  }
})();

const dataDir = path.resolve(ROOT, env('DATA_DIR', 'data'));
fs.mkdirSync(dataDir, { recursive: true });

function dashboardToken() {
  const fromEnv = env('DASHBOARD_TOKEN');
  if (fromEnv) return fromEnv;
  const f = path.join(dataDir, '.dashboard-token');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const t = crypto.randomBytes(18).toString('base64url');
  fs.writeFileSync(f, t, { mode: 0o600 });
  return t;
}

const useDeepSeek = !env('OPENAI_API_KEY') && !!env('DEEPSEEK_API_KEY');
const allowed = env('WHATSAPP_ALLOWED_NUMBERS').split(',').map(digits).filter(Boolean);
const list = (k: string) =>
  env(k)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const ghRepos = list('GITHUB_REPOS')
  .map((r) => r.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/$/, ''))
  .filter((r) => /^[\w.-]+\/[\w.-]+$/.test(r));

export const config = {
  port: Number(env('PORT', '8787')),
  host: env('HOST', '127.0.0.1'),
  dataDir,
  webDir: path.resolve(ROOT, env('WEB_DIR', 'dist')),
  token: dashboardToken(),
  publicUrl: env('PUBLIC_URL'),
  // Any OpenAI-compatible API. DEEPSEEK_API_KEY alone switches to DeepSeek with its defaults.
  openai: {
    apiKey: env('OPENAI_API_KEY') || env('DEEPSEEK_API_KEY'),
    model: env('OPENAI_MODEL') || (useDeepSeek ? 'deepseek-chat' : 'gpt-4o-mini'),
    baseUrl: env('OPENAI_BASE_URL') || (useDeepSeek ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1'),
    provider: useDeepSeek || /deepseek/i.test(env('OPENAI_BASE_URL')) ? 'DeepSeek' : 'OpenAI',
  },
  concurrency: Math.max(1, Number(env('MAX_PARALLEL_TASKS', '3'))),
  whatsapp: {
    token: env('WHATSAPP_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    allowed,
    notify: digits(env('WHATSAPP_NOTIFY_NUMBER')) || allowed[0] || '',
    graphUrl: env('WHATSAPP_GRAPH_URL', 'https://graph.facebook.com'),
    apiVersion: env('WHATSAPP_API_VERSION', 'v26.0'),
  },
  github: {
    token: env('GITHUB_TOKEN'),
    /** the only repositories the agents may touch (owner/repo) */
    repos: ghRepos,
    apiUrl: env('GITHUB_API_URL', 'https://api.github.com'),
    webhookSecret: env('GITHUB_WEBHOOK_SECRET'),
    /** GitHub logins allowed to give orders from issues / comments */
    allowedUsers: list('GITHUB_ALLOWED_USERS').map((u) => u.replace(/^@/, '').toLowerCase()),
    triggerLabel: env('GITHUB_TRIGGER_LABEL', 'articode'),
    /** approval = merge after the CEO approves; never = leave pull requests open for a human */
    merge: env('GITHUB_MERGE', 'approval') === 'never' ? ('never' as const) : ('approval' as const),
    mergeMethod: (['merge', 'squash', 'rebase'].includes(env('GITHUB_MERGE_METHOD')) ? env('GITHUB_MERGE_METHOD') : 'squash') as 'merge' | 'squash' | 'rebase',
    maxSteps: Math.max(4, Number(env('GITHUB_MAX_STEPS', '30')) || 30),
    model: env('OPENAI_GITHUB_MODEL') || env('OPENAI_MODEL') || (useDeepSeek ? 'deepseek-chat' : 'gpt-4o-mini'),
    authorDomain: env('GITHUB_AUTHOR_EMAIL_DOMAIN', 'agents.articode.local'),
    accessFile: path.resolve(ROOT, env('GITHUB_ACCESS_FILE', 'github-access.json')),
  },
};

export const whatsappEnabled = () => !!(config.whatsapp.token && config.whatsapp.phoneNumberId && config.whatsapp.verifyToken);
export const githubEnabled = () => !!(config.github.token && config.github.repos.length);

export const maskNumber = (n: string) => (n.length > 5 ? `${n.slice(0, 3)}••••${n.slice(-3)}` : n);
