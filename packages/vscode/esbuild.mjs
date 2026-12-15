import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { writeOutputs } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const common = {
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  target: 'es2022',
  metafile: true,
  write: false,
};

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
// 셋을 다 빌드한 뒤 함께 쓴다. 함께 묶은 외부 코드가 있으면 그 라이선스 전문을 끝에 붙인다(지금은 없다).
// 하나라도 실패하면 아무것도 쓰지 않아, dist 에 새 판과 예전 판이 섞이지 않는다
writeOutputs(await Promise.all(outputs.map((options) => build(options))));
