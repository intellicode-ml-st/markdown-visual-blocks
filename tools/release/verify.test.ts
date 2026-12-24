import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { RELEASE_DIR, releaseFileNames } from './artifacts.mjs';
import { ENGINE_SOURCE, VERSION_FILES, projectVersion } from './versions.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const VERSION = projectVersion(REPO);
/** verify.mjs 와 그것이 가져오는 모듈, 그리고 판과 라이선스를 읽는 파일 */
const COPIES = [
  'tools/release/verify.mjs',
  'tools/release/artifacts.mts',
  'tools/release/versions.mts',
  'packages/own-notice.mts',
  'LICENSE',
  'docs/guide/agents.md',
  'package-lock.json',
  ENGINE_SOURCE,
  ...VERSION_FILES,
];

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function copyRepo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-verify-')));
  dirs.push(dir);
  for (const file of COPIES) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(REPO, file), join(dir, file));
  }
  return dir;
}

/** package/ 아래에 files 를 담은 tar.gz 를 at 에 만든다 */
function tgz(at: string, files: Record<string, string>): void {
  const staging = mkdtempSync(join(tmpdir(), 'mdv-verify-tgz-'));
  dirs.push(staging);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(staging, 'package', name)), { recursive: true });
    writeFileSync(join(staging, 'package', name), text);
  }
  mkdirSync(dirname(at), { recursive: true });
  const made = spawnSync('tar', ['-czf', at, '-C', staging, 'package']);
  expect(made.status, String(made.stderr)).toBe(0);
}

describe('verify.mjs (스크립트째)', () => {
  // 폴더 확인이 요구하는 이름과 내용 확인이 여는 이름이 어긋나면, 내용 확인은 오류 없이 건너뛰어진다
  it('폴더 확인이 요구하는 이름의 명령줄 꾸러미를 열어 내용까지 확인한다', () => {
    const dir = copyRepo();
    const name = releaseFileNames(VERSION).find((file) => file.endsWith('.tgz'))!;
    tgz(join(dir, RELEASE_DIR, name), {
      'package.json': JSON.stringify({ name: 'mdv', version: VERSION }),
    });

    const run = spawnSync(process.execPath, ['tools/release/verify.mjs'], { cwd: dir, encoding: 'utf8' });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      '명령줄 꾸러미의 package.json: 이름 mdv 이 markdown-visual-blocks 가 아니다',
    );
  });
});
