/** 묶은 명령을 실제 프로세스로 돌려 종료 코드와 출력의 자리(표준 출력, 표준 오류)를 본다 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const F = '```';
const GOOD = `${F}mdv\nrows\n  box 가\n${F}\n`;
const BAD = `${F}mdv\nrows:\n  box 가\n${F}\n`;
let root: string;
let docs: string;

const mdv = (...args: string[]) => {
  const run = spawnSync(process.execPath, [join(root, 'dist', 'mdv.mjs'), ...args], {
    cwd: docs,
    encoding: 'utf8',
  });
  return { code: run.status, out: run.stdout, err: run.stderr };
};

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'mdv-built-'));
  docs = join(root, 'docs');
  mkdirSync(docs);
  const built = spawnSync(process.execPath, [at('../esbuild.mjs'), join(root, 'dist')], { encoding: 'utf8' });
  expect(built.status, built.stderr).toBe(0);
  writeFileSync(join(docs, 'good.md'), GOOD);
  writeFileSync(join(docs, 'bad.md'), BAD);
  writeFileSync(join(docs, '그림 하나.png'), 'x');
  writeFileSync(
    join(docs, 'images.md'),
    `${F}mdv\ncols\n  image ./그림%20하나.png\n  image 그림 하나.png\n${F}\n`,
  );
}, 60_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('mdv check', () => {
  it('깨끗하면 0, 진단이 있으면 1이고, 결과는 표준 출력에 파일 이름과 함께 나온다', () => {
    expect(mdv('check', 'good.md')).toEqual({
      code: 0,
      out: 'good.md: 전용 블록 1개, 오류 0건, 경고 0건\n',
      err: '',
    });
    const bad = mdv('check', 'bad.md');
    expect(bad).toMatchObject({ code: 1, err: '' });
    expect(bad.out).toMatch(
      /^bad\.md: 경고 MDV2005 \(줄 2\): .*\nbad\.md: 전용 블록 1개, 오류 0건, 경고 1건\n$/,
    );
  });

  it('읽지 못한 파일이 섞이면 나머지도 검사하고 2로 끝난다', () => {
    const run = mdv('check', 'none.md', 'bad.md', 'good.md');
    expect(run.code).toBe(2);
    expect(run.err).toContain('none.md: 읽지 못함');
    expect(run.out).toContain('bad.md: 경고 MDV2005');
    expect(run.out).toContain('good.md: 전용 블록 1개');
  });

  it.each([[[]], [['good.md', '--md']], [['good.md', '--image']]])(
    '파일이 없거나 모르는 옵션이면 사용법을 보이고 2로 끝난다: %j',
    (args) => {
      const run = mdv('check', ...args);
      expect(run).toMatchObject({ code: 2, out: '' });
      expect(run.err).toContain('mdv check <파일>');
    },
  );

  it('있는 이미지는 주소처럼 적었거나 빈칸이 있어도 알리지 않는다', () => {
    expect(mdv('check', 'images.md')).toMatchObject({ code: 0 });
  });

  it('파일을 만들지 않는다', () => {
    const before = readdirSync(docs);
    mdv('check', 'good.md', 'bad.md', 'images.md');
    expect(readdirSync(docs)).toEqual(before);
  });
});

describe('mdv guide', () => {
  it('안내의 원본을 그대로 출력한다', () => {
    const run = mdv('guide');
    expect(run).toMatchObject({ code: 0, err: '' });
    expect(run.out).toBe(readFileSync(at('../../../docs/guide/agents.md'), 'utf8'));
  });
});

describe('바꾸지 않은 것', () => {
  it('convert 는 경고가 있어도 변환본을 만들고 0으로 끝난다', () => {
    const run = mdv('convert', 'bad.md');
    expect(run.code).toBe(0);
    expect(run.err).toContain('MDV2005');
    expect(readdirSync(docs)).toContain('bad_converted.html');
  });

  it('convert 는 파일을 읽지 못하면 1, 사용법이 틀리면 2로 끝난다', () => {
    expect(mdv('convert', 'none.md').code).toBe(1);
    expect(mdv('convert').code).toBe(2);
    expect(mdv().code).toBe(2);
    expect(mdv('--help').code).toBe(0);
  });
});
