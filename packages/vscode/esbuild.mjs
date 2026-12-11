import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const common = { bundle: true, sourcemap: true, logLevel: 'info', target: 'es2022' };

await Promise.all([
  build({
    ...common,
    entryPoints: [here('./src/extension.ts')],
    outfile: here('./dist/extension.js'),
    platform: 'node',
    format: 'cjs',
    external: ['vscode'],
  }),
  build({
    ...common,
    entryPoints: [here('./src/preview-entry.ts')],
    outfile: here('./dist/preview.js'),
    platform: 'browser',
    format: 'iife',
  }),
  build({
    ...common,
    entryPoints: [here('./src/panel-entry.ts')],
    outfile: here('./dist/panel.js'),
    platform: 'browser',
    format: 'iife',
  }),
]);
