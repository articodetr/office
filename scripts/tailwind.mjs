// Compiles Tailwind CSS v4 through its JS API (no @tailwindcss/cli or Vite plugin needed).
// Candidates are extracted from the source files with a permissive tokenizer;
// Tailwind ignores tokens that are not valid utilities.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { compile } from 'tailwindcss';

const require = createRequire(import.meta.url);

function resolveTailwindFile(id) {
  if (id === 'tailwindcss') return require.resolve('tailwindcss/index.css');
  if (id.startsWith('tailwindcss/')) {
    const pkgDir = path.dirname(require.resolve('tailwindcss/package.json'));
    const rel = id.slice('tailwindcss/'.length);
    return path.join(pkgDir, rel.endsWith('.css') ? rel : rel + '.css');
  }
  return null;
}

export function listSourceFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?|html)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

function extractCandidates(files) {
  const set = new Set();
  const re = /[^\s"'`{}<>\\;]+/g;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const m = text.match(re);
    if (!m) continue;
    for (let t of m) {
      // strip trailing punctuation commonly glued to tokens in code
      t = t.replace(/^[(,]+|[),:]+$/g, '');
      if (t.length > 0 && t.length < 120) set.add(t);
    }
  }
  return [...set];
}

export async function buildTailwind(cssFile, srcDir, extraFiles = []) {
  const css = fs.readFileSync(cssFile, 'utf8');
  const compiler = await compile(css, {
    base: path.dirname(cssFile),
    loadStylesheet: async (id, base) => {
      const p = resolveTailwindFile(id) ?? path.resolve(base, id);
      return { path: p, base: path.dirname(p), content: fs.readFileSync(p, 'utf8') };
    },
    loadModule: async () => {
      throw new Error('Tailwind JS plugins/config are not supported in this offline build.');
    },
  });
  const files = [...listSourceFiles(srcDir), ...extraFiles];
  return { css: compiler.build(extractCandidates(files)), files };
}
