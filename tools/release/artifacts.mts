/**
 * 릴리스에 붙일 네 파일의 내용 확인. 라이선스 사본, 외부 코드 고지, 그 판의 소스 주소가 빠진 배포물이나
 * 판이 어긋난 배포물이 릴리스에 올라가지 않게 한다.
 *
 * PR 검사와 릴리스 워크플로가 같은 확인(tools/release/verify.mjs)을 돌린다. 그래서 태그를 올린 뒤에야
 * 처음 드러나는 실패가 줄어든다. 확인 함수는 문제를 한 줄씩 돌려주고, 빈 배열이면 통과다.
 *
 * Node 가 형식 표시를 지우고 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { execFileSync } from 'node:child_process';
import { licenseComment, sourceBanner } from '../../packages/own-notice.mts';

/** 묶음 파일(zip, tar.gz)의 항목 목록과 항목 내용 */
export interface Archive {
  entries: string[];
  read(entry: string): string;
}

/** 포장 결과를 모으는 폴더. 저장소 기준 경로다 */
export const RELEASE_DIR = 'release';

const NOTICE_HEAD = '외부 코드 고지 (third-party notices)';
const SHEBANG = '#!/usr/bin/env node\n';

/**
 * 명령줄 꾸러미의 npm 이름. 명령 이름은 mdv 다. npm 공개 저장소에 올리지 않아도 npm update -g 는 이 이름을
 * 공개 저장소에서 찾는다. 그래서 남이 가진 이름(mdv 는 다른 프로젝트의 꾸러미, @mdv 범위도 남의 것)을 쓰면
 * 그 꾸러미로 바뀔 수 있다. 저장소 이름을 쓴다.
 */
export const CLI_PACKAGE = 'markdown-visual-blocks';

/** VS Code 확장 묶음의 파일 이름 */
export function vsixFileName(version: string): string {
  return `mdv-${version}.vsix`;
}

/** 명령줄 꾸러미의 파일 이름. npm pack 이 꾸러미 이름과 판으로 붙인다 */
export function cliFileName(version: string): string {
  return `${CLI_PACKAGE}-${version}.tgz`;
}

/**
 * 릴리스에 붙는 네 파일의 이름. 이름순이다. 묶음 둘의 이름은 위 두 함수로만 만든다. 이름이 따로 적히면
 * 폴더 확인은 통과하는데 내용 확인은 파일을 못 찾아 말없이 건너뛰는 일이 생긴다.
 */
export function releaseFileNames(version: string): string[] {
  return ['main.js', 'manifest.json', vsixFileName(version), cliFileName(version)];
}

/** 릴리스 폴더에 정확히 네 파일만 있는가. 예전 판의 파일이 남으면 엉뚱한 파일이 릴리스에 붙는다 */
export function checkReleaseDir(files: string[], version: string): string[] {
  const expected = releaseFileNames(version);
  const missing = expected.filter((name) => !files.includes(name));
  const extra = files.filter((name) => !expected.includes(name));
  return [
    ...(missing.length ? [`${RELEASE_DIR}/ 에 없다: ${missing.join(', ')}`] : []),
    ...(extra.length ? [`${RELEASE_DIR}/ 에 있으면 안 된다: ${extra.join(', ')}`] : []),
  ];
}

/** 태그와 저장소의 판이 같은가 */
export function checkTag(tag: string, version: string): string[] {
  return tag === version ? [] : [`태그 ${tag} 가 저장소의 판 ${version} 과 다르다`];
}

const VSIX_REQUIRED = [
  'extension/package.json',
  'extension/LICENSE.txt',
  'extension/dist/extension.js',
  'extension/dist/preview.js',
  'extension/dist/panel.js',
];
const VSIX_FORBIDDEN = /^extension\/(src|test|node_modules)\/|\.map$/;

/** VS Code 확장 묶음. vsce 는 LICENSE 를 LICENSE.txt 로 이름을 바꿔 넣는다 */
export function checkVsix(vsix: Archive, version: string, license: string): string[] {
  const problems: string[] = [];
  const missing = VSIX_REQUIRED.filter((entry) => !vsix.entries.includes(entry));
  if (missing.length) problems.push(`vsix 에 없다: ${missing.join(', ')}`);
  const forbidden = vsix.entries.filter((entry) => VSIX_FORBIDDEN.test(entry));
  if (forbidden.length) problems.push(`vsix 에 들어가면 안 된다: ${forbidden.join(', ')}`);
  if (vsix.entries.includes('extension/LICENSE.txt') && vsix.read('extension/LICENSE.txt') !== license) {
    problems.push('vsix 의 LICENSE.txt 가 저장소의 LICENSE 와 다르다');
  }
  if (vsix.entries.includes('extension/package.json')) {
    const manifest = JSON.parse(vsix.read('extension/package.json')) as Record<string, unknown>;
    if (manifest.version !== version)
      problems.push(`vsix 의 판 ${String(manifest.version)} 이 ${version} 과 다르다`);
    if (!manifest.repository) problems.push('vsix 의 package.json 에 소스를 받을 곳(repository)이 없다');
  }
  return problems;
}

const CLI_ENTRIES = [
  'package/LICENSE',
  'package/dist/agents.md',
  'package/dist/mdv.mjs',
  'package/package.json',
];

/** 명령줄 npm 꾸러미. guide 는 mdv guide 가 출력하는 안내의 원본(docs/guide/agents.md)이다 */
export function checkCliPackage(tgz: Archive, version: string, license: string, guide: string): string[] {
  const problems: string[] = [];
  const entries = [...tgz.entries].sort();
  if (entries.join('\n') !== CLI_ENTRIES.join('\n')) {
    problems.push(`명령줄 꾸러미의 파일이 ${CLI_ENTRIES.join(', ')} 가 아니다: ${entries.join(', ')}`);
  }
  if (entries.includes('package/LICENSE') && tgz.read('package/LICENSE') !== license) {
    problems.push('명령줄 꾸러미의 LICENSE 가 저장소의 LICENSE 와 다르다');
  }
  if (entries.includes('package/dist/agents.md') && tgz.read('package/dist/agents.md') !== guide) {
    problems.push('명령줄 꾸러미의 안내(agents.md)가 docs/guide/agents.md 와 다르다');
  }
  if (entries.includes('package/package.json')) {
    const manifest = JSON.parse(tgz.read('package/package.json')) as {
      name?: string;
      version?: string;
      private?: boolean;
      dependencies?: Record<string, string>;
      engines?: { node?: string };
      bin?: Record<string, string>;
      repository?: unknown;
    };
    const wrong = [
      manifest.name !== CLI_PACKAGE && `이름 ${String(manifest.name)} 이 ${CLI_PACKAGE} 가 아니다`,
      manifest.version !== version && `판 ${String(manifest.version)} 이 ${version} 과 다르다`,
      manifest.private !== undefined && '비공개 표시(private)가 남아 있다',
      !manifest.dependencies?.['@resvg/resvg-js'] && 'PNG 변환기(@resvg/resvg-js)가 의존성에 없다',
      manifest.engines?.node !== '>=22' && `Node 하한이 >=22 가 아니다: ${String(manifest.engines?.node)}`,
      manifest.bin?.mdv !== 'dist/mdv.mjs' && '실행 파일(bin.mdv)이 dist/mdv.mjs 가 아니다',
      !manifest.repository && '소스를 받을 곳(repository)이 없다',
    ].filter((problem): problem is string => typeof problem === 'string');
    problems.push(...wrong.map((problem) => `명령줄 꾸러미의 package.json: ${problem}`));
  }
  if (entries.includes('package/dist/mdv.mjs')) {
    const script = tgz.read('package/dist/mdv.mjs');
    if (!script.startsWith(`${SHEBANG}${sourceBanner(version)}\n`)) {
      problems.push('mdv.mjs 가 실행 줄과 머리 주석(이름, 판, 소스 주소)으로 시작하지 않는다');
    }
    if (!script.includes(NOTICE_HEAD) || !script.includes('---- markdown-it ')) {
      problems.push('mdv.mjs 에 외부 코드 고지가 없다');
    }
  }
  return problems;
}

/** Obsidian 플러그인. 받는 사람에게 가는 파일이 이 둘뿐이라 GPL 전문도 main.js 안에 있어야 한다 */
export function checkObsidian(mainJs: string, manifestJson: string, version: string): string[] {
  const problems: string[] = [];
  if (!mainJs.startsWith(`${sourceBanner(version)}\n`)) {
    problems.push('main.js 가 머리 주석(이름, 판, 소스 주소)으로 시작하지 않는다');
  }
  if (!mainJs.includes(licenseComment())) problems.push('main.js 에 GPL 전문이 없다');
  if (!mainJs.includes(NOTICE_HEAD)) problems.push('main.js 에 외부 코드 고지가 없다');
  const manifest = JSON.parse(manifestJson) as { id?: string; version?: string; author?: string };
  if (manifest.version !== version)
    problems.push(`manifest.json 의 판 ${String(manifest.version)} 이 ${version} 과 다르다`);
  if (manifest.id !== 'mdv') problems.push(`manifest.json 의 id 가 mdv 가 아니다: ${String(manifest.id)}`);
  if (manifest.author !== 'Intellicode Inc.') {
    problems.push(`manifest.json 의 author 가 Intellicode Inc. 가 아니다: ${String(manifest.author)}`);
  }
  return problems;
}

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
/** 폴더 항목은 빼고 파일만 남긴다 */
const filesOnly = (listing: string): string[] =>
  listing.split('\n').filter((line) => line && !line.endsWith('/'));

/** zip 묶음(.vsix). 시스템의 unzip 으로 읽는다 */
export function readZip(path: string): Archive {
  return {
    entries: filesOnly(run('unzip', ['-Z1', path])),
    read: (entry) => run('unzip', ['-p', path, entry]),
  };
}

/** tar.gz 묶음(.tgz). 시스템의 tar 로 읽는다 */
export function readTgz(path: string): Archive {
  return {
    entries: filesOnly(run('tar', ['-tzf', path])),
    read: (entry) => run('tar', ['-xzOf', path, entry]),
  };
}
