/**
 * 외부 코드 고지. 빌드가 결과물에 함께 묶은 외부 꾸러미의 라이선스 전문을 결과물 끝에 주석으로 붙인다.
 *
 * MIT·BSD 는 복사본에 저작권 문구와 허가 문구를 함께 넣으라고 요구한다. esbuild 는 `@license` 한 줄 주석만
 * 옮기므로 전문은 따로 넣는다. 고지 파일을 옆에 두지 않고 결과물 안에 넣는 까닭: Obsidian 은 플러그인을
 * 설치할 때 main.js 와 manifest.json 만 받아 가고, 플레이그라운드는 HTML 파일 하나로 다닌다.
 *
 * 꾸러미 목록은 esbuild 의 metafile(실제로 묶은 파일 목록)에서 뽑으므로, 묶는 코드가 바뀌면 고지도 따라 바뀐다.
 * 각 제품의 빌드 스크립트(packages/*\/esbuild.mjs)와 가이드 빌드가 함께 쓴다. Node 가 형식 표시를 지우고
 * 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** esbuild metafile 에서 쓰는 부분 */
export interface Metafile {
  inputs: Record<string, unknown>;
}

const NODE_MODULES = 'node_modules/';
const LICENSE_FILE = /^(licen[cs]e|copying)([.-].*)?$/i;
const SOURCE_MAP_LINE = /\n\/\/# sourceMappingURL=[^\n]*\n?$/;

/** 묶음에 든 외부 꾸러미의 폴더. metafile 과 같은 기준(빌드한 작업 폴더)의 경로이고 이름순이다 */
export function bundledPackageDirs(metafile: Metafile): string[] {
  const dirs = new Set<string>();
  for (const input of Object.keys(metafile.inputs)) {
    const at = input.lastIndexOf(NODE_MODULES);
    if (at < 0) continue;
    const rest = input.slice(at + NODE_MODULES.length).split('/');
    const name = rest[0]?.startsWith('@') ? rest.slice(0, 2) : rest.slice(0, 1);
    dirs.add(input.slice(0, at + NODE_MODULES.length) + name.join('/'));
  }
  return [...dirs].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en') || a.localeCompare(b, 'en'));
}

const nameOf = (dir: string): string => dir.slice(dir.lastIndexOf(NODE_MODULES) + NODE_MODULES.length);

interface Manifest {
  name: string;
  version: string;
  license?: string;
}

/** 한 꾸러미의 고지: 머리줄과 라이선스 파일 전문 */
function noticeOf(dir: string, cwd: string): string {
  const path = join(cwd, dir);
  const { name, version, license } = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')) as Manifest;
  const files = readdirSync(path)
    .filter((file) => LICENSE_FILE.test(file))
    .sort();
  if (files.length === 0)
    throw new Error(`외부 꾸러미 ${name} 에 라이선스 파일이 없어 고지를 만들 수 없다 (${dir})`);
  const texts = files.map((file) => readFileSync(join(path, file), 'utf8').trimEnd());
  if (texts.some((text) => text.includes('*/'))) {
    throw new Error(`외부 꾸러미 ${name} 의 라이선스에 주석을 닫는 글자(*/)가 있어 주석으로 넣을 수 없다`);
  }
  return [`---- ${name} ${version} (${license ?? '라이선스 이름 없음'}) ----`, '', texts.join('\n\n')].join(
    '\n',
  );
}

/** 결과물 끝에 붙일 고지 주석. 묶인 외부 꾸러미가 없으면 빈 문자열이다. cwd 는 빌드한 작업 폴더 */
export function noticeComment(metafile: Metafile, cwd: string = process.cwd()): string {
  const dirs = bundledPackageDirs(metafile);
  if (dirs.length === 0) return '';
  return [
    '/*!',
    '외부 코드 고지 (third-party notices)',
    '이 파일에는 아래 외부 코드가 함께 묶여 있다. 각 코드는 자신의 라이선스를 따른다.',
    '',
    dirs.map((dir) => noticeOf(dir, cwd)).join('\n\n'),
    '*/',
  ].join('\n');
}

/** 만든 파일 끝에 고지를 붙인다. 소스맵 줄이 있으면 그 줄이 마지막에 남도록 앞에 넣는다 */
export function appendNotice(file: string, metafile: Metafile, cwd: string = process.cwd()): void {
  const notice = noticeComment(metafile, cwd);
  if (!notice) return;
  const text = readFileSync(file, 'utf8');
  const map = SOURCE_MAP_LINE.exec(text);
  const body = map ? text.slice(0, map.index) : text.trimEnd();
  writeFileSync(file, `${body}\n${notice}\n${map ? map[0].replace(/^\n/, '') : ''}`);
}
