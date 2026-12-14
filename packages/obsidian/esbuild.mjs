import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appendNotice } from '../third-party-notices.mts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const result = await build({
  entryPoints: [here('./src/main.ts')],
  outfile: here('./dist/main.js'),
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  logLevel: 'info',
  metafile: true,
});
// 함께 묶은 외부 코드(markdown-it 등)의 라이선스 전문을 끝에 붙인다. Obsidian 은 main.js 와 manifest.json 만 받아 가므로 파일 안에 넣는다
appendNotice(here('./dist/main.js'), result.metafile);
copyFileSync(here('./manifest.json'), here('./dist/manifest.json'));
