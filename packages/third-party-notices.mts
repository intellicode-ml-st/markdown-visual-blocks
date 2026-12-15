/**
 * 외부 코드 고지. 빌드가 결과물에 함께 묶은 외부 꾸러미의 라이선스 전문을 결과물 끝에 주석으로 붙인다.
 *
 * MIT·BSD 는 복사본에 저작권 문구와 허가 문구를 함께 넣으라고 요구한다. esbuild 는 `@license` 한 줄 주석만
 * 옮기므로 전문은 따로 넣는다. 고지 파일을 옆에 두지 않고 결과물 안에 넣는 까닭: Obsidian 은 플러그인을
 * 설치할 때 main.js 와 manifest.json 만 받아 가고, 플레이그라운드는 HTML 파일 하나로 다닌다.
 *
 * 꾸러미 목록은 esbuild 의 metafile 에서 출력마다 실제로 들어간 입력(bytesInOutput > 0)만 보고 뽑는다.
 * 최상위 inputs 에는 트리 셰이킹으로 빠진 파일도 남기 때문이다. 어느 꾸러미인지 정할 수 없는 외부 코드가
 * 들어 있거나 라이선스 파일을 찾지 못하면, 고지 없이 내보내지 않도록 빌드를 멈춘다.
 *
 * 각 제품의 빌드 스크립트(packages/*\/esbuild.mjs)와 가이드 빌드가 함께 쓴다. Node 가 형식 표시를 지우고
 * 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** esbuild metafile 에서 쓰는 부분 */
export interface Metafile {
  outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }>;
}

/** esbuild 빌드 결과에서 쓰는 부분. write: false, metafile: true 로 빌드한 결과다 */
export interface BuildResult {
  metafile?: Metafile;
  outputFiles?: { path: string; text: string }[];
}

/** 경로를 읽는 기준 */
export interface Where {
  /** 빌드한 작업 폴더. metafile 의 경로는 이 폴더 기준이다. 기본은 지금 작업 폴더 */
  cwd?: string;
  /**
   * 우리 코드가 있는 폴더들. 이 안에서 node_modules 밖에 있는 코드만 우리 코드로 본다. 기본은 저장소의
   * packages/ 와 tools/ 다. 저장소 전체로 잡으면 `file:./vendor/foo` 로 들인 남의 코드도 우리 코드가 된다
   */
  own?: string[];
}

const REPO = fileURLToPath(new URL('..', import.meta.url));
const OWN = [join(REPO, 'packages'), join(REPO, 'tools')];
const NODE_MODULES = 'node_modules/';
/** 빌드가 뺀 파일. 브라우저 빌드에서 꾸러미가 빼라고 적은 파일 자리에 빈 껍데기만 들어간다 */
const DISABLED = '(disabled):';
const LICENSE_FILE = /^(licen[cs]e|copying)([.-].*)?$/i;
const SOURCE_MAP_LINE = /\n\/\/# sourceMappingURL=[^\n]*\n?$/;
const SCRIPT_FILE = /\.[cm]?js$/;

/** 결과물에 실제로 들어간 외부 꾸러미의 폴더. cwd 기준 경로이고, 꾸러미 이름순이다 */
export function bundledPackageDirs(
  metafile: Metafile,
  { cwd = process.cwd(), own = OWN }: Where = {},
): string[] {
  const dirs = new Set<string>();
  for (const output of Object.values(metafile.outputs)) {
    for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
      if (bytesInOutput === 0 || input.startsWith(DISABLED)) continue;
      const at = input.lastIndexOf(NODE_MODULES);
      if (at < 0) {
        const path = resolve(cwd, input);
        if (own.some((dir) => isInside(dir, path))) continue;
        throw new Error(
          `${input} 는 우리 코드 폴더(packages/, tools/) 밖이면서 node_modules 안도 아니어서 어느 꾸러미인지 알 수 없다. ` +
            '고지를 만들 수 없다 (file: 나 npm link 로 들인 꾸러미일 수 있다)',
        );
      }
      const rest = input.slice(at + NODE_MODULES.length).split('/');
      const name = rest[0]?.startsWith('@') ? rest.slice(0, 2) : rest.slice(0, 1);
      dirs.add(input.slice(0, at + NODE_MODULES.length) + name.join('/'));
    }
  }
  return [...dirs].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en') || a.localeCompare(b, 'en'));
}

const nameOf = (dir: string): string => dir.slice(dir.lastIndexOf(NODE_MODULES) + NODE_MODULES.length);

function isInside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return !isAbsolute(rel) && rel.split(sep)[0] !== '..';
}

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

/** 결과물 끝에 붙일 고지 주석. 들어간 외부 꾸러미가 없으면 빈 문자열이다 */
export function noticeComment(metafile: Metafile, where: Where = {}): string {
  const dirs = bundledPackageDirs(metafile, where);
  if (dirs.length === 0) return '';
  const cwd = where.cwd ?? process.cwd();
  return [
    '/*!',
    '외부 코드 고지 (third-party notices)',
    '이 파일에는 아래 외부 코드가 함께 묶여 있다. 각 코드는 자신의 라이선스를 따른다.',
    '',
    dirs.map((dir) => noticeOf(dir, cwd)).join('\n\n'),
    '*/',
  ].join('\n');
}

/** 스크립트 글 끝에 고지를 붙인다. 소스맵 줄이 있으면 그 줄이 마지막에 남도록 앞에 넣는다 */
export function attachNotice(text: string, notice: string): string {
  if (!notice) return text;
  const map = SOURCE_MAP_LINE.exec(text);
  const body = map ? text.slice(0, map.index) : text.trimEnd();
  return `${body}\n${notice}\n${map ? map[0].replace(/^\n/, '') : ''}`;
}

/**
 * 빌드 결과물을 고지를 붙여 쓴다. 모든 결과의 고지를 다 만든 뒤에 쓰기 시작하므로, 고지를 만들다 멈추면
 * 예전 결과물이 그대로 남는다. 고지 없는 결과물이 먼저 써지지 않도록 write: false 로 빌드한 결과만 받는다.
 */
export function writeOutputs(results: BuildResult[], where: Where = {}): void {
  const files = results.flatMap(({ metafile, outputFiles }) => {
    if (!metafile || !outputFiles) {
      throw new Error('고지를 붙여 쓰려면 esbuild 를 write: false, metafile: true 로 빌드해야 한다');
    }
    const notice = noticeComment(metafile, where);
    return outputFiles.map(({ path, text }) => ({
      path,
      text: SCRIPT_FILE.test(path) ? attachNotice(text, notice) : text,
    }));
  });
  for (const { path, text } of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}
