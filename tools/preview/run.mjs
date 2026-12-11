/**
 * 개발용 미리보기의 실행기. 화면과 본체를 묶은 뒤 본체를 부른다.
 * 실행: npm run preview -- 문서.md [--once 폴더]
 */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cache = join(root, 'node_modules', '.cache', 'mdv-preview');
mkdirSync(cache, { recursive: true });

const page = await build({
  entryPoints: [join(root, 'tools/preview/page.ts')],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  write: false,
  logLevel: 'warning',
});
await build({
  entryPoints: [join(root, 'tools/preview/main.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(cache, 'main.mjs'),
  logLevel: 'warning',
});
const { main } = await import(pathToFileURL(join(cache, 'main.mjs')).href);
process.exit(await main(process.argv.slice(2), page.outputFiles[0].text));
