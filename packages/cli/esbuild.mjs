import { build } from 'esbuild';
import { chmodSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sourceBanner } from '../own-notice.mts';
import { writeOutputs } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { version } = JSON.parse(readFileSync(here('./package.json'), 'utf8'));
const result = await build({
  entryPoints: [here('./src/main.ts')],
  outfile: here('./dist/mdv.mjs'),
  bundle: true,
  platform: 'node',
  // PNG 변환기는 기계마다 다른 실행 파일을 쓴다. 꾸러미에 넣지 않고 실행할 때 찾는다
  external: ['@resvg/resvg-js'],
  format: 'esm',
  target: 'es2022',
  // 실행 줄 다음에 이름·판·소스 주소 한 줄. GPL 전문은 꾸러미의 LICENSE 파일로 준다
  banner: { js: `#!/usr/bin/env node\n${sourceBanner(version)}` },
  logLevel: 'info',
  metafile: true,
  write: false,
});
// 함께 묶은 외부 코드(markdown-it 등)의 라이선스 전문을 끝에 붙여 쓴다. 고지를 만들지 못하면 아무것도 쓰지 않는다
writeOutputs([result]);
chmodSync(here('./dist/mdv.mjs'), 0o755);
