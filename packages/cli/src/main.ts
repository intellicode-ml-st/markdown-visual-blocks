/**
 * mdv 명령. 지금은 convert 하나다.
 *   mdv convert <문서.md>... [--md] [--watch]
 * 문서 옆에 이름_converted.html (또는 --md 일 때 이름_converted.md)을 만든다. 원문은 건드리지 않는다.
 */
import MarkdownIt from 'markdown-it';
import { readFileSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import type { ImageTable } from '@mdv/engine';
import { convertedPage } from '@mdv/web';
import { convertedPath, readImageInfo } from '@mdv/markdown';
import { convertMarkdown, imagePaths, pickBlocks, renderImages, type Format } from './convert';

const USAGE = `사용법: mdv convert <파일>... [--md | --image] [--block N[,N...]] [--line L] [--watch]
  (기본)       문서 전체를 이름_converted.html 로 만든다
  --md         본문을 Markdown 으로 둔 이름_converted.md 를 만든다
  --image      전용 블록을 이미지로 저장한다: 이름-mdv-N.svg 와 .png (N 은 문서에서 몇 번째 블록인지)
               단독 파일(.mdv)은 이름.svg 와 .png
  --block N    --image 에서 N 번째 블록만. 쉼표로 여러 개: --block 2,4
  --line L     --image 에서 L 번째 줄이 든 블록만
  --watch      파일이 바뀔 때마다 다시 만든다`;

/** PNG 의 배율. 화면에서 저장하는 것과 같다 */
const PNG_SCALE = 2;

function loadImages(markdown: string, folder: string, single = false): ImageTable {
  const table: ImageTable = {};
  for (const path of imagePaths(markdown, single)) {
    try {
      const bytes = readFileSync(resolve(folder, path));
      const info = readImageInfo(bytes);
      table[path] = info
        ? {
            href: `data:${info.mime};base64,${bytes.toString('base64')}`,
            width: info.width,
            height: info.height,
          }
        : null;
    } catch {
      table[path] = null;
    }
  }
  return table;
}

function convertFile(file: string, format: Format): void {
  const markdown = readFileSync(file, 'utf8');
  const converted = convertMarkdown(markdown, format, loadImages(markdown, dirname(file)));
  const target = format === 'md' ? convertedPath(file).replace(/\.html$/, '.md') : convertedPath(file);
  const title = basename(file).replace(/\.[^.]+$/, '');
  const output =
    format === 'md'
      ? converted.markdown
      : convertedPage(
          title,
          converted.finish(new MarkdownIt({ html: true, linkify: true }).render(converted.markdown)),
        );
  writeFileSync(target, output);
  for (const warning of converted.warnings) console.error(`${basename(file)}: ${warning}`);
  console.log(
    `${target} (그림 ${converted.figures}개${converted.warnings.length ? `, 경고 ${converted.warnings.length}건` : ''})`,
  );
}

/** SVG 를 PNG 로 바꾼다. 변환기(@resvg/resvg-js)가 없으면 undefined */
async function toPng(svg: string): Promise<Buffer | undefined> {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    return new Resvg(svg, { fitTo: { mode: 'zoom', value: PNG_SCALE }, font: { loadSystemFonts: true } })
      .render()
      .asPng();
  } catch {
    return undefined;
  }
}

async function imageFile(file: string, numbers: number[], line: number | undefined): Promise<void> {
  const text = readFileSync(file, 'utf8');
  const single = file.endsWith('.mdv');
  const all = renderImages(text, loadImages(text, dirname(file), single), single);
  const picked = pickBlocks(all, numbers, line);
  const base = file.replace(/\.[^./\\]+$/, '');
  const name = basename(file);
  const missing = numbers.filter((n) => !all.some((b) => b.number === n));
  if (missing.length > 0)
    throw new Error(`블록 ${missing.join(', ')}번이 없음. 이 문서의 전용 블록은 ${all.length}개.`);
  if (picked.length === 0)
    throw new Error(all.length === 0 ? '전용 블록이 없음.' : '고른 줄에 전용 블록이 없음.');
  const chosen = numbers.length > 0 || line !== undefined;
  for (const block of picked) {
    for (const warning of block.warnings) console.error(`${name}: ${warning}`);
    if (!block.svg) {
      // 고르지 않았는데 그림이 없는 블록(설정, 숨김)은 조용히 넘어간다
      if (chosen || block.warnings.length > 0)
        console.error(`${name}: 블록 ${block.number}번(줄 ${block.from})은 그림이 없어 건너뜀.`);
      continue;
    }
    const target = single ? base : `${base}-mdv-${block.number}`;
    writeFileSync(`${target}.svg`, block.svg);
    const png = await toPng(block.svg);
    if (png) writeFileSync(`${target}.png`, png);
    console.log(`${target}.svg${png ? `, ${basename(target)}.png` : ' (PNG 변환기가 없어 SVG 만 저장)'}`);
  }
}

const [command, ...rest] = process.argv.slice(2);
const files: string[] = [];
const flags = new Set<string>();
const numbers: number[] = [];
let line: number | undefined;
let bad = false;
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i]!;
  if (arg === '--block' || arg === '--line') {
    const values = (rest[++i] ?? '').split(',').map(Number);
    if (values.length === 0 || values.some((v) => !Number.isInteger(v) || v < 1)) bad = true;
    else if (arg === '--block') numbers.push(...values);
    else line = values[0];
  } else if (arg === '--md' || arg === '--image' || arg === '--watch') flags.add(arg);
  else if (arg.startsWith('--')) bad = true;
  else files.push(resolve(arg));
}
const image = flags.has('--image');
// 블록을 고르는 것은 이미지에서만 뜻이 있다. 문서 변환은 언제나 문서 전체다
if ((numbers.length > 0 || line !== undefined) && !image) bad = true;
if (image && flags.has('--md')) bad = true;
if (command !== 'convert' || files.length === 0 || bad) {
  console.error(USAGE);
  process.exit(command === '--help' || command === 'help' ? 0 : 2);
}

const format: Format = flags.has('--md') ? 'md' : 'html';
let failed = false;
const run = async (file: string): Promise<void> => {
  try {
    if (image) await imageFile(file, numbers, line);
    else convertFile(file, format);
  } catch (error) {
    failed = true;
    console.error(`${file}: 변환하지 못함. ${error instanceof Error ? error.message : String(error)}`);
  }
};
for (const file of files) await run(file);

if (flags.has('--watch')) {
  console.log('바뀌는 것을 기다리는 중. 끝내려면 Ctrl+C.');
  for (const file of files) {
    let timer: NodeJS.Timeout | undefined;
    watch(file, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(file), 150);
    });
  }
} else if (failed) {
  process.exit(1);
}
