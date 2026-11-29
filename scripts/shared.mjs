import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTailwind } from './tailwind.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const srcDir = path.join(root, 'src');

/** esbuild plugin: any imported `*.css` inside src is run through Tailwind v4. */
export const tailwindPlugin = {
  name: 'tailwind-v4',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async (args) => {
      if (!args.path.startsWith(srcDir)) return undefined;
      const t0 = Date.now();
      const { css, files } = await buildTailwind(args.path, srcDir, [path.join(root, 'index.html')]);
      if (process.env.TW_VERBOSE) console.log(`[tailwind] ${(css.length / 1024).toFixed(0)}kB in ${Date.now() - t0}ms`);
      return { contents: css, loader: 'css', watchFiles: files };
    });
  },
};

export function baseOptions({ dev }) {
  return {
    entryPoints: { main: path.join(srcDir, 'main.tsx') },
    bundle: true,
    format: 'esm',
    target: ['es2022', 'chrome110', 'safari16', 'firefox115'],
    jsx: 'automatic',
    sourcemap: dev ? 'inline' : false,
    minify: !dev,
    legalComments: 'none',
    define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') },
    loader: { '.png': 'dataurl', '.svg': 'dataurl', '.woff2': 'dataurl' },
    plugins: [tailwindPlugin],
    logLevel: 'warning',
  };
}

/** Turns the Vite-style index.html into one that loads esbuild output. */
export function transformHtml({ cssHref, jsHref, inlineCss, inlineJs, liveReload }) {
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const head = inlineCss != null ? `<style>${inlineCss}</style>` : `<link rel="stylesheet" href="${cssHref}" />`;
  const body =
    inlineJs != null
      ? `<script type="module">${inlineJs.replace(/<\/script/gi, '<\\/script')}</script>`
      : `<script type="module" src="${jsHref}"></script>`;
  const reload = liveReload
    ? `<script>new EventSource('/esbuild').addEventListener('change',()=>location.reload())</script>`
    : '';
  html = html.replace('</head>', `    ${head}\n  </head>`);
  html = html.replace(/<script type="module" src="\/src\/main\.tsx"><\/script>/, () => body + reload);
  return html;
}
