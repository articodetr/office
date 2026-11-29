// Bundles the Node server (server/*.ts + shared src modules) into server-dist/server.mjs.
import path from 'node:path';
import * as esbuild from 'esbuild';
import { root } from './shared.mjs';

await esbuild.build({
  entryPoints: [path.join(root, 'server/index.ts')],
  outfile: path.join(root, 'server-dist/server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  logLevel: 'warning',
  legalComments: 'none',
});
console.log('✓ server built → server-dist/server.mjs');
