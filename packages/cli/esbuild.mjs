import { build } from 'esbuild';
import { chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
await build({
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
});
chmodSync(here('./dist/mdv.mjs'), 0o755);
