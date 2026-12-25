/** 묶은 명령을 실제 프로세스로 돌려 종료 코드와 출력의 자리(표준 출력, 표준 오류)를 본다 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const F = '```';
const GOOD = `${F}mdv\nrows\n  box 가\n${F}\n`;
const BAD = `${F}mdv\nrows:\n  box 가\n${F}\n`;
// 1x1 PNG
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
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
  writeFileSync(join(docs, 'dot.png'), DOT);
  mkdirSync(join(docs, '폴더.png'));
  writeFileSync(join(docs, 'one.mdv'), 'cols\n  image ./dot.png\n  box 설명\n');
  writeFileSync(join(docs, 'one-bad.mdv'), 'cols\n  image ./none.png\n  image ./그림%20하나.png\n');
  writeFileSync(join(docs, 'suffix.md'), `${F}mdv\ncols\n  image ./dot.png?v=1\n  image ./dot.png#x\n${F}\n`);
  writeFileSync(join(docs, '점 하나.png'), DOT);
  writeFileSync(join(docs, '100%.png'), DOT);
  // 이름에 %20 이 그대로 든 파일은 이미지가 아니다. 이 파일을 먼저 찾는지 가려낸다
  writeFileSync(join(docs, '점%20둘.png'), 'x');
  writeFileSync(join(docs, '점 둘.png'), DOT);
  const written = ['./점%20하나.png', './dot.png?v=1', './100%.png', './100%.png?v=1'];
  writeFileSync(
    join(docs, 'written.md'),
    `${F}mdv\ncols\n${written.map((w) => `  image ${w}\n`).join('')}${F}\n`,
  );
  writeFileSync(join(docs, 'written.mdv'), `cols\n${written.map((w) => `  image ${w}\n`).join('')}`);
  writeFileSync(join(docs, 'literal.md'), `${F}mdv\ncols\n  image ./점%20둘.png\n${F}\n`);
  writeFileSync(join(docs, 'not-file.md'), `${F}mdv\ncols\n  image ./폴더.png\n  image\n${F}\n`);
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

  it('경로 뒤에 ?나 #이 붙어도 있는 파일이면 알리지 않는다', () => {
    expect(mdv('check', 'suffix.md')).toMatchObject({ code: 0 });
  });

  it('검사를 통과한 이미지는 변환한 그림에도 들어간다 (#74)', () => {
    expect(mdv('check', 'written.md')).toMatchObject({ code: 0 });
    expect(mdv('convert', 'written.md')).toMatchObject({ code: 0, err: '' });
    const page = readFileSync(join(docs, 'written_converted.html'), 'utf8');
    expect(page.match(/<image href="data:image\/png/g)).toHaveLength(4);

    expect(mdv('check', 'written.mdv')).toMatchObject({ code: 0 });
    expect(mdv('convert', 'written.mdv', '--image').err).not.toContain('MDV5005');
    const svg = readFileSync(join(docs, 'written.svg'), 'utf8');
    expect(svg.match(/<image href="data:image\/png/g)).toHaveLength(4);
  });

  it('적힌 이름 그대로의 파일이 있으면 주소로 풀지 않고 그 파일을 쓴다', () => {
    expect(mdv('convert', 'literal.md').err).toContain('MDV5005 (줄 3)');
  });

  it('단독 파일도 채운 경로의 없는 이미지를 값을 적은 줄에 알린다. 변환도 같은 줄이다 (#74)', () => {
    const body =
      'define 카드\n  image $그림\ncols\n  use 카드\n    $그림 = ./없음1.png\n  use 카드\n    $그림 = ./없음2.png\n';
    writeFileSync(join(docs, 'filled.mdv'), body);
    writeFileSync(join(docs, 'filled.md'), `${F}mdv\n${body}${F}\n`);
    const lines = (text: string) => [...text.matchAll(/MDV5005 \(줄 (\d+)\)/g)].map((m) => Number(m[1]));
    expect(lines(mdv('check', 'filled.mdv').out)).toEqual([5, 7]);
    expect(lines(mdv('check', 'filled.md').out)).toEqual([6, 8]);
    expect(lines(mdv('convert', 'filled.md').err)).toEqual([6, 8]);
  });

  it('폴더와 비운 경로는 이미지가 없는 것으로 알린다', () => {
    const run = mdv('check', 'not-file.md');
    expect(run.code).toBe(1);
    expect(run.out.match(/MDV5005 \(줄 [34]\)/g)).toEqual(['MDV5005 (줄 3)', 'MDV5005 (줄 4)']);
  });

  it('단독 파일의 이미지는 convert --image 와 같게 판정한다', () => {
    expect(mdv('check', 'one.mdv')).toMatchObject({
      code: 0,
      out: 'one.mdv: 전용 블록 1개, 오류 0건, 경고 0건\n',
    });
    const refs = (text: string) => text.match(/MDV\d+ \(줄 \d+\)/g);
    const bad = mdv('check', 'one-bad.mdv');
    expect(bad.code).toBe(1);
    expect(refs(bad.out)).toEqual(['MDV5005 (줄 2)', 'MDV5005 (줄 3)']);
    expect(refs(mdv('convert', 'one-bad.mdv', '--image').err)).toEqual(refs(bad.out));
  });

  it('파일을 만들지 않는다', () => {
    const before = readdirSync(docs);
    mdv('check', 'good.md', 'bad.md', 'images.md');
    expect(readdirSync(docs)).toEqual(before);
  });
});

describe('mdv fix (#70)', () => {
  const OLD = `${F}mdv\r\ncols\r\n  box #a $이름\r\n  box #b 나\r\na -> b\r\n---\r\n이름: 김\r\n${F}\r\n`;
  const NEW = OLD.replace('a -> b', '#a -> #b').replace('이름: 김', () => '$이름 = 김');
  const write = (name: string, body: string | Buffer) => writeFileSync(join(docs, name), body);
  const read = (name: string) => readFileSync(join(docs, name), 'utf8');

  it('파일을 바로 고치고, 바꾼 줄과 남은 진단을 보인다', () => {
    write('old.md', `\uFEFF${OLD}`);
    expect(mdv('fix', 'old.md')).toEqual({
      code: 0,
      out: [
        'old.md: 줄 5 고침: a -> b  =>  #a -> #b',
        'old.md: 줄 7 고침: 이름: 김  =>  $이름 = 김',
        'old.md: 2줄 고침.',
        'old.md: 전용 블록 1개, 오류 0건, 경고 0건',
        '',
      ].join('\n'),
      err: '',
    });
    expect(read('old.md')).toBe(`\uFEFF${NEW}`);
  });

  it('--dry-run 은 같은 것을 보이고 파일은 그대로 둔다', () => {
    write('dry.md', OLD);
    const run = mdv('fix', '--dry-run', 'dry.md');
    expect(run).toMatchObject({ code: 0, err: '' });
    expect(run.out).toContain('dry.md: 줄 5 고칠 것: a -> b  =>  #a -> #b\n');
    expect(run.out).toContain('dry.md: 2줄을 고칠 수 있음. 파일은 그대로 둠. 고친 뒤의 검사:\n');
    expect(read('dry.md')).toBe(OLD);
  });

  it('손으로 고칠 것이 남으면 알리고 1로 끝난다. 단독 파일도 고친다', () => {
    write('left.mdv', 'cols\n  box #a 가\n  box #b 나\na -> b\na -> 없음\n');
    const run = mdv('fix', 'left.mdv');
    expect(run.code).toBe(1);
    expect(run.out).toContain('left.mdv: 1줄 고침.');
    expect(run.out).toMatch(/경고 MDV1015 \(줄 5\)/);
    expect(read('left.mdv')).toBe('cols\n  box #a 가\n  box #b 나\n#a -> #b\na -> 없음\n');
  });

  it('바꿀 것이 없으면 파일을 쓰지 않는다', () => {
    write('clean.md', GOOD);
    utimesSync(join(docs, 'clean.md'), 1000, 1000);
    expect(mdv('fix', 'clean.md')).toMatchObject({
      code: 0,
      out: 'clean.md: 고칠 옛 표기가 없음.\nclean.md: 전용 블록 1개, 오류 0건, 경고 0건\n',
    });
    expect(statSync(join(docs, 'clean.md')).mtimeMs).toBe(1_000_000);
  });

  it('UTF-8 이 아닌 파일, 없는 파일, 쓸 수 없는 파일은 건드리지 않고 2로 끝난다. 나머지는 고친다', () => {
    const broken = Buffer.concat([Buffer.from(OLD), Buffer.from([0xb0, 0xa1])]);
    write('euc.md', broken);
    write('locked.md', OLD);
    chmodSync(join(docs, 'locked.md'), 0o444);
    write('ok.md', OLD);
    const run = mdv('fix', 'euc.md', 'none.md', 'locked.md', 'ok.md');
    expect(run.code).toBe(2);
    expect(run.err).toMatch(/euc\.md: .*UTF-8/);
    expect(run.err).toContain('none.md: 읽지 못함.');
    expect(run.err).toContain('locked.md: 쓰지 못함.');
    expect(run.out).not.toContain('locked.md: 줄');
    expect(readFileSync(join(docs, 'euc.md')).equals(broken)).toBe(true);
    expect(read('ok.md')).toBe(NEW);
  });

  it('파일이 없거나 모르는 옵션이면 사용법을 보이고 2로 끝난다', () => {
    for (const args of [[], ['--dry-run'], ['--write', 'good.md']]) {
      const run = mdv('fix', ...args);
      expect(run.code).toBe(2);
      expect(run.err).toContain('mdv fix [--dry-run] <파일>');
    }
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
