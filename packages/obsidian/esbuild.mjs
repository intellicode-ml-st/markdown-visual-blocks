import { build } from 'esbuild';
import { copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { licenseComment, sourceBanner } from '../own-notice.mts';
import { writeOutputs } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { version } = JSON.parse(readFileSync(here('./manifest.json'), 'utf8'));
const result = await build({
  entryPoints: [here('./src/main.ts')],
  outfile: here('./dist/main.js'),
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  // 맨 앞에 이름·판·소스 주소 한 줄, 끝에 GPL 전문. Obsidian 은 main.js 와 manifest.json 만 받아 가서 LICENSE 파일을 옆에 둘 수 없다
  banner: { js: sourceBanner(version) },
  footer: { js: licenseComment() },
  logLevel: 'info',
  metafile: true,
  write: false,
});
// 함께 묶은 외부 코드(markdown-it 등)의 라이선스 전문을 끝에 붙여 쓴다. Obsidian 은 main.js 와 manifest.json 만 받아 가므로 파일 안에 넣는다.
// 고지를 만들지 못하면 main.js 도 manifest.json 도 쓰지 않아, 예전 판이 짝을 맞춘 채 남는다
writeOutputs([result]);
copyFileSync(here('./manifest.json'), here('./dist/manifest.json'));
