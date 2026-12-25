/**
 * mdv 명령.
 *   mdv check <문서.md>...     파일을 만들지 않고 틀린 줄을 알린다
 *   mdv fix [--dry-run] <문서.md>...  옛 표기를 새 표기로 바꾼다. 원문을 고치는 명령은 이것뿐이다
 *   mdv guide                 에이전트에게 줄 한 쪽 안내를 출력한다
 *   mdv convert <문서.md>... [--md] [--image] [--watch]
 * 문서 옆에 이름_converted.html (또는 --md 일 때 이름_converted.md)을 만든다. 변환은 원문을 건드리지 않는다.
 * --md --image 는 그림을 이미지 파일로 저장하고 변환본에는 그 참조를 넣는다.
 */
import MarkdownIt from 'markdown-it';
import { readFileSync, statSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import type { ImageTable } from '@mdv/engine';
import { convertedPage } from '@mdv/web';
import { blockImageName, convertedPath, fixText, imageNames, readImageInfo } from '@mdv/markdown';
import { checkText, missingImages } from './check';
import { toPng as renderPng } from './png';
import { serialRunner } from './serial';
import { convertMarkdown, imagePaths, pickBlocks, renderImages, type Format } from './convert';

const USAGE = `사용법: mdv convert <파일>... [--md] [--image] [--block N[,N...]] [--line L] [--watch]
  (기본)       문서 전체를 이름_converted.html 로 만든다
  --md         본문을 Markdown 으로 둔 이름_converted.md 를 만든다
  --image      전용 블록을 이미지로 저장한다: 이름-mdv-N.svg 와 .png (N 은 문서에서 몇 번째 블록인지)
               단독 파일(.mdv)은 이름.svg 와 .png
  --md --image 이름_converted.md 를 만들되, 그림을 문서에 넣지 않고 이름-mdv-N.svg 와 .png 로 저장해
               그 참조를 넣는다. Markdown 안의 SVG 를 지우는 곳(GitHub 등)에 올릴 때 쓴다
  --block N    --image 만 줄 때, N 번째 블록만. 쉼표로 여러 개: --block 2,4
  --line L     --image 만 줄 때, L 번째 줄이 든 블록만
  --watch      파일이 바뀔 때마다 다시 만든다

        mdv check <파일>...
  파일을 만들지 않고, 전용 블록에서 틀린 줄을 알린다
  종료 코드: 0 깨끗함, 1 고칠 것이 있음(경고 포함), 2 검사하지 못함

        mdv fix [--dry-run] <파일>...
  옛 표기(a -> b, 이름: 값)를 새 표기(#a -> #b, $이름 = 값)로 바꿔 파일에 쓰고, 남은 진단을 알린다
  --dry-run    바뀔 줄만 보이고 파일은 그대로 둔다
  종료 코드: 0 남은 것 없음, 1 손으로 고칠 것이 남음, 2 읽거나 쓰지 못함

        mdv guide
  에이전트에게 줄 한 쪽 문법 안내를 출력한다`;

/** PNG 의 배율. 화면에서 저장하는 것과 같다 */
const PNG_SCALE = 2;

/** 문서에 적힌 이미지 경로의 파일. 없으면 undefined */
function findImage(folder: string, path: string): string | undefined {
  return imageNames(path)
    .map((name) => resolve(folder, name))
    .find((file) => {
      try {
        return statSync(file).isFile();
      } catch {
        return false;
      }
    });
}

function loadImages(markdown: string, folder: string, single = false): ImageTable {
  const table: ImageTable = {};
  for (const path of imagePaths(markdown, single)) {
    try {
      const bytes = readFileSync(findImage(folder, path) ?? resolve(folder, path));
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

async function convertFile(file: string, format: Format, linked = false): Promise<void> {
  const markdown = readFileSync(file, 'utf8');
  // 이미지 파일의 이름은 --image 가 만드는 것과 같다
  const converted = convertMarkdown(
    markdown,
    format,
    loadImages(markdown, dirname(file)),
    linked ? (n) => `${basename(blockImageName(file, n))}.svg` : undefined,
  );
  let pngs = 0;
  let noRenderer = false;
  for (const image of converted.images) {
    const target = blockImageName(file, image.number);
    writeFileSync(`${target}.svg`, image.svg);
    const result = await renderPng(image.svg, PNG_SCALE);
    if (result.png) {
      writeFileSync(`${target}.png`, result.png);
      pngs++;
    }
    if (!result.png && result.missing) noRenderer = true;
    if (result.png ? result.note : !result.missing)
      console.error(`${basename(target)}: ${result.png ? result.note : result.reason}`);
  }
  const target = convertedPath(file, format);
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
  const saved = linked
    ? `, 이미지 파일 ${converted.images.length}개${
        pngs === converted.images.length
          ? ''
          : noRenderer
            ? ' (PNG 변환기가 없어 SVG 만 저장)'
            : ` (PNG ${converted.images.length - pngs}개를 만들지 못해 그 그림은 SVG 만 저장)`
      }`
    : '';
  console.log(
    `${target} (그림 ${converted.figures}개${saved}${converted.warnings.length ? `, 경고 ${converted.warnings.length}건` : ''})`,
  );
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
    const target = single ? base : blockImageName(file, block.number);
    writeFileSync(`${target}.svg`, block.svg);
    const result = await renderPng(block.svg, PNG_SCALE);
    if (result.png) writeFileSync(`${target}.png`, result.png);
    if (result.png && result.note) console.error(`${basename(target)}: ${result.note}`);
    console.log(`${target}.svg${result.png ? `, ${basename(target)}.png` : ` (${result.reason})`}`);
  }
}

/** 돌려주는 값은 종료 코드다. 읽지 못한 파일이 있어도 나머지는 검사한다 */
function check(files: string[]): number {
  let code = 0;
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      code = 2;
      console.error(`${file}: 읽지 못함. ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    code = Math.max(code, report(file, text));
  }
  return code;
}

/** 글을 검사해 진단과 요약을 보인다. 돌려주는 값은 종료 코드다. file 은 이미지를 찾을 기준이다 */
function report(file: string, text: string): number {
  const folder = dirname(file);
  const single = file.endsWith('.mdv');
  const images = single
    ? loadImages(text, folder, true)
    : missingImages(text, (path) => findImage(folder, path) !== undefined);
  const result = checkText(text, single, images);
  for (const line of result.lines) console.log(`${file}: ${line}`);
  return result.failed ? 1 : 0;
}

/** 옛 표기를 고쳐 쓰고 남은 진단을 보인다. dry 면 쓰지 않을 뿐 나머지는 같다 */
function fix(files: string[], dry: boolean): number {
  let code = 0;
  for (const file of files) {
    let doing = '읽지';
    try {
      const bytes = readFileSync(file);
      const text = bytes.toString('utf8');
      // 다시 쓰면 다른 인코딩의 글자가 깨진다
      if (!Buffer.from(text).equals(bytes)) {
        code = 2;
        console.error(`${file}: UTF-8 문서가 아니라 고치지 않음.`);
        continue;
      }
      const fixed = fixText(text, file.endsWith('.mdv'));
      const count = fixed.edits.length;
      doing = '쓰지';
      if (count > 0 && !dry) writeFileSync(file, fixed.text);
      for (const { line, from, to } of fixed.edits)
        console.log(`${file}: 줄 ${line} ${dry ? '고칠 것' : '고침'}: ${from}  =>  ${to}`);
      const summary =
        count === 0
          ? '고칠 옛 표기가 없음.'
          : dry
            ? `${count}줄을 고칠 수 있음. 파일은 그대로 둠. 고친 뒤의 검사:`
            : `${count}줄 고침.`;
      console.log(`${file}: ${summary}`);
      code = Math.max(code, report(file, fixed.text));
    } catch (error) {
      code = 2;
      console.error(`${file}: ${doing} 못함. ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return code;
}

async function convert(rest: string[]): Promise<void> {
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
  // --md --image: 문서 변환이다. 그림을 이미지 파일로 저장하고 변환본에는 그 참조를 넣는다
  const linked = flags.has('--image') && flags.has('--md');
  const image = flags.has('--image') && !linked;
  // 블록을 고르는 것은 이미지에서만 뜻이 있다. 문서 변환은 언제나 문서 전체다
  if ((numbers.length > 0 || line !== undefined) && !image) bad = true;
  // 단독 파일(.mdv)에는 감쌀 문서가 없다. 이미지로만 저장한다
  if (linked && files.some((f) => f.endsWith('.mdv'))) bad = true;
  if (files.length === 0 || bad) {
    console.error(USAGE);
    process.exit(2);
  }

  const format: Format = flags.has('--md') ? 'md' : 'html';
  let failed = false;
  const run = async (file: string): Promise<void> => {
    try {
      if (image) await imageFile(file, numbers, line);
      else await convertFile(file, format, linked);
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
      // 앞선 실행이 끝난 뒤에 다음 실행을 시작한다. 겹치면 늦게 끝난 오래된 결과가 마지막에 저장될 수 있다
      const enqueue = serialRunner();
      watch(file, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          void enqueue(() => run(file));
        }, 150);
      });
    }
  } else if (failed) {
    process.exit(1);
  }
}

const [command, ...rest] = process.argv.slice(2);
const isFile = (arg: string): boolean => !arg.startsWith('-');
// process.exit 은 파이프로 받는 쪽이 다 읽기 전에 끝낼 수 있다. 긴 글을 내는 명령은 종료 코드만 정한다
if (command === 'check' && rest.length > 0 && rest.every(isFile)) {
  process.exitCode = check(rest);
} else if (
  command === 'fix' &&
  rest.some(isFile) &&
  rest.every((arg) => isFile(arg) || arg === '--dry-run')
) {
  process.exitCode = fix(rest.filter(isFile), rest.includes('--dry-run'));
} else if (command === 'guide' && rest.length === 0) {
  process.stdout.write(readFileSync(new URL('./agents.md', import.meta.url), 'utf8'));
} else if (command === 'convert') {
  await convert(rest);
} else {
  console.error(USAGE);
  process.exitCode = command === '--help' || command === 'help' ? 0 : 2;
}
