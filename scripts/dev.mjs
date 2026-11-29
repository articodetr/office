// Dev server: esbuild watch + serve with live reload and Tailwind v4.
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { root, baseOptions, transformHtml } from './shared.mjs';

const port = Number(process.env.PORT || 5173);
const devDir = path.join(root, '.dev');
fs.rmSync(devDir, { recursive: true, force: true });
fs.mkdirSync(path.join(devDir, 'assets'), { recursive: true });
fs.writeFileSync(
  path.join(devDir, 'index.html'),
  transformHtml({ cssHref: '/assets/main.css', jsHref: '/assets/main.js', liveReload: true }),
);

const ctx = await esbuild.context({ ...baseOptions({ dev: true }), outdir: path.join(devDir, 'assets') });
await ctx.watch();
const { hosts } = await ctx.serve({ servedir: devDir, port, host: '0.0.0.0' });
console.log(`\n  ArtiCode Virtual Office — dev server\n  ➜ http://localhost:${port}/  (${hosts.join(', ')})\n`);
