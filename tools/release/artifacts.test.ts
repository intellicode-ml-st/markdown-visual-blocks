import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { licenseComment, sourceBanner } from '../../packages/own-notice.mjs';
import {
  type Archive,
  checkCliPackage,
  checkObsidian,
  checkReleaseDir,
  checkTag,
  checkVsix,
  readTgz,
  readZip,
  releaseFileNames,
} from './artifacts.mjs';

const V = '0.1.0-rc.1';
const LICENSE = 'GNU GENERAL PUBLIC LICENSE\nVersion 3\n';
const GUIDE = '# MDV 쓰기: 에이전트용 한 쪽 안내\n';
const NOTICE = '/*!\n외부 코드 고지 (third-party notices)\n\n---- markdown-it 15.0.0 (MIT) ----\n*/\n';
const REPOSITORY = {
  type: 'git',
  url: 'git+https://github.com/intellicode-ml-st/markdown-visual-blocks.git',
};

/** 이름과 내용을 든 가짜 묶음. 값이 undefined 인 항목은 빠진다 */
function archive(files: Record<string, string | undefined>): Archive {
  const present = Object.entries(files).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const map = new Map(present);
  return {
    entries: present.map(([name]) => name),
    read: (entry) => {
      const text = map.get(entry);
      if (text === undefined) throw new Error(`${entry} 가 없다`);
      return text;
    },
  };
}
const json = (value: unknown) => JSON.stringify(value);

function vsix(over: Record<string, string | undefined> = {}): Archive {
  return archive({
    'extension/package.json': json({ name: 'mdv', version: V, repository: REPOSITORY }),
    'extension/LICENSE.txt': LICENSE,
    'extension/dist/extension.js': 'x',
    'extension/dist/preview.js': 'x',
    'extension/dist/panel.js': 'x',
    '[Content_Types].xml': '<x/>',
    'extension.vsixmanifest': '<x/>',
    ...over,
  });
}

const CLI_MANIFEST = {
  name: 'markdown-visual-blocks',
  version: V,
  bin: { mdv: 'dist/mdv.mjs' },
  dependencies: { '@resvg/resvg-js': '^2.6.2' },
  engines: { node: '>=22' },
  repository: REPOSITORY,
};
function cli(manifest: Record<string, unknown> = {}, over: Record<string, string | undefined> = {}): Archive {
  return archive({
    'package/package.json': json({ ...CLI_MANIFEST, ...manifest }),
    'package/LICENSE': LICENSE,
    'package/dist/agents.md': GUIDE,
    'package/dist/mdv.mjs': `#!/usr/bin/env node\n${sourceBanner(V)}\nconsole.log(1);\n${NOTICE}`,
    ...over,
  });
}

const MAIN_JS = `${sourceBanner(V)}\n"use strict";\n${licenseComment()}\n${NOTICE}`;
const OBSIDIAN_MANIFEST = { id: 'mdv', name: 'MD Visual Block', version: V, author: 'Intellicode Inc.' };
const manifest = (over: Record<string, unknown> = {}) => json({ ...OBSIDIAN_MANIFEST, ...over });

describe('릴리스 폴더', () => {
  it('네 파일의 이름은 판을 담는다', () =>
    expect(releaseFileNames(V)).toEqual([
      'main.js',
      'manifest.json',
      `mdv-${V}.vsix`,
      `markdown-visual-blocks-${V}.tgz`,
    ]));
  it('정확히 네 파일이면 통과한다', () => expect(checkReleaseDir(releaseFileNames(V), V)).toEqual([]));
  it('빠진 파일을 잡는다', () =>
    expect(checkReleaseDir(['main.js', 'manifest.json', `mdv-${V}.vsix`], V)).toHaveLength(1));
  it('예전 판의 파일이 남아 있으면 잡는다', () =>
    expect(checkReleaseDir([...releaseFileNames(V), 'mdv-0.0.1.vsix'], V)).toHaveLength(1));
  it('다른 파일이 섞여 있으면 잡는다', () =>
    expect(checkReleaseDir([...releaseFileNames(V), 'notes.md'], V)).toHaveLength(1));
});

describe('태그', () => {
  it('판과 같으면 통과한다', () => expect(checkTag('0.1.0', '0.1.0')).toEqual([]));
  it('판과 다르면 잡는다', () => expect(checkTag('0.1.0', '0.1.0-rc.1')).toHaveLength(1));
});

describe('VS Code 확장', () => {
  it('다 맞으면 통과한다', () => expect(checkVsix(vsix(), V, LICENSE)).toEqual([]));
  it.each([
    'extension/package.json',
    'extension/LICENSE.txt',
    'extension/dist/extension.js',
    'extension/dist/preview.js',
    'extension/dist/panel.js',
  ])('%s 가 빠지면 잡는다', (entry) =>
    expect(checkVsix(vsix({ [entry]: undefined }), V, LICENSE).length).toBeGreaterThan(0),
  );
  it.each([
    'extension/src/extension.ts',
    'extension/test/a.test.ts',
    'extension/node_modules/x/index.js',
    'extension/dist/extension.js.map',
  ])('%s 가 들어 있으면 잡는다', (entry) =>
    expect(checkVsix(vsix({ [entry]: 'x' }), V, LICENSE)).toHaveLength(1),
  );
  it('LICENSE 가 저장소의 것과 다르면 잡는다', () =>
    expect(checkVsix(vsix({ 'extension/LICENSE.txt': 'MIT' }), V, LICENSE)).toHaveLength(1));
  it('판이 다르면 잡는다', () =>
    expect(
      checkVsix(
        vsix({ 'extension/package.json': json({ version: '0.0.1', repository: REPOSITORY }) }),
        V,
        LICENSE,
      ),
    ).toHaveLength(1));
  it('저장소 주소가 없으면 잡는다', () =>
    expect(checkVsix(vsix({ 'extension/package.json': json({ version: V }) }), V, LICENSE)).toHaveLength(1));
});

describe('명령줄 꾸러미', () => {
  it('다 맞으면 통과한다', () => expect(checkCliPackage(cli(), V, LICENSE, GUIDE)).toEqual([]));
  it('다른 파일이 들어 있으면 잡는다', () =>
    expect(checkCliPackage(cli({}, { 'package/src/main.ts': 'x' }), V, LICENSE, GUIDE)).toHaveLength(1));
  it('LICENSE 가 빠지면 잡는다', () =>
    expect(
      checkCliPackage(cli({}, { 'package/LICENSE': undefined }), V, LICENSE, GUIDE).length,
    ).toBeGreaterThan(0));
  it('LICENSE 가 저장소의 것과 다르면 잡는다', () =>
    expect(checkCliPackage(cli({}, { 'package/LICENSE': 'MIT' }), V, LICENSE, GUIDE)).toHaveLength(1));
  it('안내가 빠지거나 저장소의 것과 다르면 잡는다', () => {
    const without = cli({}, { 'package/dist/agents.md': undefined });
    expect(checkCliPackage(without, V, LICENSE, GUIDE).length).toBeGreaterThan(0);
    const old = cli({}, { 'package/dist/agents.md': '옛 안내' });
    expect(checkCliPackage(old, V, LICENSE, GUIDE)).toHaveLength(1);
  });
  it.each<[string, Record<string, unknown>]>([
    ['판이 다르다', { version: '0.0.1' }],
    // npm 의 mdv 는 다른 프로젝트의 꾸러미다. 그 이름이면 npm update -g 가 이것을 그 꾸러미로 바꾼다
    ['꾸러미 이름이 다르다', { name: 'mdv' }],
    ['비공개 표시가 남았다', { private: true }],
    ['PNG 변환기가 의존성에 없다', { dependencies: {} }],
    ['Node 하한이 다르다', { engines: { node: '>=26' } }],
    ['실행 파일 자리가 다르다', { bin: { mdv: 'mdv.mjs' } }],
    ['저장소 주소가 없다', { repository: undefined }],
  ])('package.json: %s', (_, manifest) =>
    expect(checkCliPackage(cli(manifest), V, LICENSE, GUIDE)).toHaveLength(1),
  );
  it('머리 주석이 없으면 잡는다', () =>
    expect(
      checkCliPackage(
        cli({}, { 'package/dist/mdv.mjs': `#!/usr/bin/env node\nconsole.log(1);\n${NOTICE}` }),
        V,
        LICENSE,
        GUIDE,
      ),
    ).toHaveLength(1));
  it('외부 코드 고지가 없으면 잡는다', () =>
    expect(
      checkCliPackage(
        cli({}, { 'package/dist/mdv.mjs': `#!/usr/bin/env node\n${sourceBanner(V)}\nx\n` }),
        V,
        LICENSE,
        GUIDE,
      ),
    ).toHaveLength(1));
});

describe('Obsidian 플러그인', () => {
  it('다 맞으면 통과한다', () => expect(checkObsidian(MAIN_JS, manifest(), V)).toEqual([]));
  it('머리 주석이 없으면 잡는다', () =>
    expect(checkObsidian(MAIN_JS.slice(sourceBanner(V).length + 1), manifest(), V)).toHaveLength(1));
  it('GPL 전문이 없으면 잡는다', () =>
    expect(checkObsidian(MAIN_JS.replace(licenseComment(), ''), manifest(), V)).toHaveLength(1));
  it('외부 코드 고지가 없으면 잡는다', () =>
    expect(checkObsidian(MAIN_JS.replace(NOTICE, ''), manifest(), V)).toHaveLength(1));
  it.each<[string, Record<string, unknown>]>([
    ['판이 다르다', { version: '0.0.1' }],
    ['id 가 다르다', { id: 'mdv-beta' }],
    ['작성자가 다르다', { author: 'local' }],
  ])('manifest.json: %s', (_, over) => expect(checkObsidian(MAIN_JS, manifest(over), V)).toHaveLength(1));
});

describe('묶음 읽기', () => {
  let dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs = [];
  });
  /** files 를 담은 임시 폴더 */
  function folder(files: Record<string, string>): string {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-artifacts-')));
    dirs.push(dir);
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, 'src', name)), { recursive: true });
      writeFileSync(join(dir, 'src', name), text);
    }
    return dir;
  }
  const files = { 'package/package.json': '{"version":"1"}', 'package/dist/mdv.mjs': '한글 내용' };

  it('tar.gz 의 목록과 내용을 읽는다', () => {
    const dir = folder(files);
    spawnSync('tar', ['-czf', join(dir, 'a.tgz'), '-C', join(dir, 'src'), 'package'], { encoding: 'utf8' });
    const tgz = readTgz(join(dir, 'a.tgz'));
    expect(tgz.entries.sort()).toEqual(Object.keys(files).sort());
    expect(tgz.read('package/dist/mdv.mjs')).toBe('한글 내용');
  });

  const hasZip = spawnSync('zip', ['-v']).status === 0;
  it.skipIf(!hasZip)('zip 의 목록과 내용을 읽는다', () => {
    const dir = folder(files);
    spawnSync('zip', ['-qr', join(dir, 'a.zip'), 'package'], { cwd: join(dir, 'src') });
    const zip = readZip(join(dir, 'a.zip'));
    expect(zip.entries.sort()).toEqual(Object.keys(files).sort());
    expect(zip.read('package/dist/mdv.mjs')).toBe('한글 내용');
  });
});
