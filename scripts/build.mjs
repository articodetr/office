// Production build with esbuild + Tailwind v4.
//   node scripts/build.mjs           -> dist/ (index.html + assets/)
//   node scripts/build.mjs --single  -> dist-single/index.html (one self-contained file)
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { root, baseOptions, transformHtml } from './shared.mjs';

const single = process.argv.includes('--single');
const outDir = path.join(root, single ? 'dist-single' : 'dist');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });

const t0 = Date.now();
const result = await esbuild.build({
  ...baseOptions({ dev: false }),
  outdir: path.join(outDir, 'assets'),
  write: !single,
  metafile: true,
});

if (single) {
  const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const css = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  fs.writeFileSync(path.join(outDir, 'index.html'), transformHtml({ inlineCss: css, inlineJs: js }));
  fs.rmSync(path.join(outDir, 'assets'), { recursive: true, force: true });
} else {
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    transformHtml({ cssHref: './assets/main.css', jsHref: './assets/main.js' }),
  );
}

const size = (p) => (fs.statSync(p).size / 1024).toFixed(0) + ' kB';
const files = single ? ['index.html'] : ['index.html', 'assets/main.js', 'assets/main.css'];
console.log(`✓ built in ${Date.now() - t0}ms → ${path.relative(root, outDir)}/`);
for (const f of files) console.log('   ', f.padEnd(18), size(path.join(outDir, f)));
