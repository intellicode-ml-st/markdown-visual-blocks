/**
 * 판 번호. 세 배포물(VS Code 확장, Obsidian 플러그인, 명령줄 도구)은 판 번호 하나를 같이 쓴다.
 * 그 번호가 적힌 일곱 파일, 잠금 파일의 작업공간 항목 여섯, 엔진이 SVG 에 적는 판(ENGINE_VERSION)을 함께 읽고 바꾼다.
 * 엔진의 판도 저장소의 판을 따른다. 판은 main 을 공개할 때마다 올리므로, 공개된 판끼리는 "같은 판이면 같은 SVG" 가
 * 지켜진다. dev 에서는 공개와 공개 사이에 그림이 바뀌어도 판이 같을 수 있다.
 *
 * 판 꼴은 `x.y.z` 또는 `x.y.z-식별자.n` 이다(예: 0.1.0, 0.1.0-rc.1). Obsidian 과 BRAT 는 릴리스 태그와
 * manifest.json 의 판이 같기를 바라므로 태그에도 같은 꼴을 쓰고, 앞에 v 를 붙이지 않는다.
 *
 * 판 올리기 명령(tools/release.mjs), main 공개(tools/publish-main.mjs), 배포물 내용 확인과 릴리스 워크플로가
 * 함께 쓴다. Node 가 형식 표시를 지우고 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 판 번호가 적힌 파일. 저장소 기준 경로다 */
export const VERSION_FILES: readonly string[] = [
  'packages/engine/package.json',
  'packages/web/package.json',
  'packages/markdown/package.json',
  'packages/vscode/package.json',
  'packages/obsidian/package.json',
  'packages/cli/package.json',
  'packages/obsidian/manifest.json',
];

/** 엔진이 그린 SVG 에 적는 판(data-mdv-engine). 저장소 기준 경로다 */
export const ENGINE_SOURCE = 'packages/engine/src/index.ts';
const ENGINE_VERSION_LINE = /^(export const ENGINE_VERSION = ')([^']*)(';)$/m;

/** 작업공간. 잠금 파일의 packages["<작업공간>"].version 에도 판이 적힌다 */
export const WORKSPACES: readonly string[] = [
  'packages/engine',
  'packages/web',
  'packages/markdown',
  'packages/vscode',
  'packages/obsidian',
  'packages/cli',
];

const LOCK = 'package-lock.json';
const RELEASE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-z]+)\.(0|[1-9]\d*))?$/;
/** 맨 위 단계의 판 줄. 안쪽 객체의 version 은 들여쓰기가 더 깊어 걸리지 않는다 */
const TOP_VERSION_LINE = /^( {2}"version": ")[^"]*(")/m;

interface Lock {
  packages: Record<string, { version?: string }>;
}

export function isReleaseVersion(version: string): boolean {
  return RELEASE_VERSION.test(version);
}

/** 판의 앞뒤. a 가 뒤면 양수, 앞이면 음수, 같으면 0. 정식판은 같은 번호의 예비판보다 뒤다 */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x.numbers[i] !== y.numbers[i]) return x.numbers[i]! - y.numbers[i]!;
  if (!x.pre || !y.pre) return (x.pre ? -1 : 0) - (y.pre ? -1 : 0);
  if (x.pre.tag !== y.pre.tag) return x.pre.tag < y.pre.tag ? -1 : 1;
  return x.pre.number - y.pre.number;
}

function parts(version: string): { numbers: number[]; pre?: { tag: string; number: number } } {
  const match = RELEASE_VERSION.exec(version);
  if (!match) throw new Error(`${version} 은 판 꼴(예: 0.1.0, 0.1.0-rc.1)이 아니다`);
  const [, major, minor, patch, tag, number] = match;
  return {
    numbers: [Number(major), Number(minor), Number(patch)],
    pre: tag === undefined ? undefined : { tag, number: Number(number) },
  };
}

/** 판이 적힌 곳마다의 판. 잠금 파일 항목은 `package-lock.json#<작업공간>` 으로 적는다 */
export function readVersions(root: string): Map<string, string> {
  const versions = new Map<string, string>();
  for (const file of VERSION_FILES) {
    const { version } = JSON.parse(readFileSync(join(root, file), 'utf8')) as { version?: string };
    versions.set(file, version ?? '(없음)');
  }
  const lock = readLock(root);
  for (const workspace of WORKSPACES) {
    versions.set(`${LOCK}#${workspace}`, lock.packages[workspace]?.version ?? '(없음)');
  }
  versions.set(
    ENGINE_SOURCE,
    ENGINE_VERSION_LINE.exec(readFileSync(join(root, ENGINE_SOURCE), 'utf8'))?.[2] ?? '(없음)',
  );
  return versions;
}

/** 저장소의 판. 한 곳이라도 다르면 어긋난 곳을 모두 적어 멈춘다 */
export function projectVersion(root: string): string {
  const versions = readVersions(root);
  const counts = new Map<string, number>();
  for (const version of versions.values()) counts.set(version, (counts.get(version) ?? 0) + 1);
  if (counts.size === 1) return [...counts.keys()][0]!;
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
  const odd = [...versions].filter(([, version]) => version !== common).map(([at, v]) => `${at}: ${v}`);
  throw new Error(`판 번호가 어긋난다. 대부분은 ${common} 인데 다음이 다르다\n${odd.join('\n')}`);
}

/** 일곱 파일, 잠금 파일, 엔진 소스의 판을 바꾼다. 판 줄 말고는 손대지 않는다 */
export function setVersion(root: string, version: string): void {
  if (!isReleaseVersion(version)) throw new Error(`${version} 은 판 꼴(예: 0.1.0, 0.1.0-rc.1)이 아니다`);
  const lock = readLock(root);
  const texts = VERSION_FILES.map((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    if (!TOP_VERSION_LINE.test(text)) throw new Error(`${file} 에서 맨 위 단계의 판 줄을 찾지 못했다`);
    return text.replace(TOP_VERSION_LINE, `$1${version}$2`);
  });
  for (const workspace of WORKSPACES) {
    const entry = lock.packages[workspace];
    if (!entry) throw new Error(`${LOCK} 에 ${workspace} 항목이 없다`);
    entry.version = version;
  }
  const engine = readFileSync(join(root, ENGINE_SOURCE), 'utf8');
  if (!ENGINE_VERSION_LINE.test(engine))
    throw new Error(`${ENGINE_SOURCE} 에서 ENGINE_VERSION 줄을 찾지 못했다`);
  // 다 읽고 바꾼 뒤에 쓴다. 중간에 멈추면 아무 파일도 바뀌지 않는다
  VERSION_FILES.forEach((file, i) => writeFileSync(join(root, file), texts[i]!));
  writeFileSync(join(root, LOCK), JSON.stringify(lock, null, 2) + '\n');
  writeFileSync(join(root, ENGINE_SOURCE), engine.replace(ENGINE_VERSION_LINE, `$1${version}$3`));
}

function readLock(root: string): Lock {
  return JSON.parse(readFileSync(join(root, LOCK), 'utf8')) as Lock;
}
