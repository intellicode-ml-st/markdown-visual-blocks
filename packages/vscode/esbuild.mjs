import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { appendNotice } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const common = { bundle: true, sourcemap: true, logLevel: 'info', target: 'es2022', metafile: true };

const outputs = [
  {
    ...common,
    entryPoints: [here('./src/extension.ts')],
    outfile: here('./dist/extension.js'),
    platform: 'node',
    format: 'cjs',
    external: ['vscode'],
  },
  {
    ...common,
    entryPoints: [here('./src/preview-entry.ts')],
    outfile: here('./dist/preview.js'),
    platform: 'browser',
    format: 'iife',
  },
  {
    ...common,
    entryPoints: [here('./src/panel-entry.ts')],
    outfile: here('./dist/panel.js'),
    platform: 'browser',
    format: 'iife',
  },
];
// 함께 묶은 외부 코드가 있으면 그 라이선스 전문을 끝에 붙인다 (지금은 없어서 바뀌는 것이 없다)
await Promise.all(
  outputs.map(async (options) => appendNotice(options.outfile, (await build(options)).metafile)),
);
