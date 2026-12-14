import { build } from 'esbuild';
import { chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appendNotice } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const result = await build({
  entryPoints: [here('./src/main.ts')],
  outfile: here('./dist/mdv.mjs'),
  bundle: true,
  platform: 'node',
  // PNG 변환기는 기계마다 다른 실행 파일을 쓴다. 꾸러미에 넣지 않고 실행할 때 찾는다
  external: ['@resvg/resvg-js'],
  format: 'esm',
  target: 'es2022',
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'info',
  metafile: true,
});
// 함께 묶은 외부 코드(markdown-it 등)의 라이선스 전문을 끝에 붙인다
appendNotice(here('./dist/mdv.mjs'), result.metafile);
chmodSync(here('./dist/mdv.mjs'), 0o755);
