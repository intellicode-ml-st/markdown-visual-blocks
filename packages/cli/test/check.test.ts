import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkText, localImages, missingImages } from '../src/check';

const F = '```';
const doc = (...body: string[]) => [`${F}mdv`, ...body, F, ''].join('\n');

describe('mdv check 의 판정', () => {
  it('흔한 실수(rows 뒤의 콜론)를 줄 번호와 함께 알리고 실패로 본다 (#69)', () => {
    const bad = checkText(doc('rows:', '  box #a 가', '  box #b 나', '#a -> #b'));
    expect(bad).toMatchObject({ blocks: 1, failed: true });
    expect(bad.lines[0]).toMatch(/^경고 MDV2005 \(줄 2\): .*"rows"/);
    expect(bad.lines.at(-1)).toBe('전용 블록 1개, 오류 0건, 경고 1건');

    const good = checkText(doc('rows', '  box #a 가', '  box #b 나', '#a -> #b'));
    expect(good).toEqual({ lines: ['전용 블록 1개, 오류 0건, 경고 0건'], blocks: 1, failed: false });
  });

  it('그리지 못하는 블록은 오류로 센다', () => {
    const { lines, failed } = checkText(doc(''));
    expect(failed).toBe(true);
    expect(lines[0]).toMatch(/^오류 MDV1010 /);
    expect(lines.at(-1)).toBe('전용 블록 1개, 오류 1건, 경고 0건');
  });

  it('전용 블록이 없으면 그렇다고 알리고 실패로 보지 않는다', () => {
    expect(checkText('# 글만\n')).toEqual({ lines: ['전용 블록이 없음.'], blocks: 0, failed: false });
  });

  it('인용문 안의 블록도 문서의 줄 번호로 알린다', () => {
    const text = `> 글\n>\n> ${F}mdv\n> rows:\n>   box 가\n> ${F}\n`;
    expect(checkText(text).lines[0]).toContain('(줄 4)');
  });

  it('미리보기에서 보이는 것(웹 이미지, 서식 있는 md)은 알리지 않는다', () => {
    const text = doc('cols', '  image https://example.com/a.png', '  md', '    **굵게**');
    expect(checkText(text).failed).toBe(false);
  });

  it('단독 파일의 md 서식 알림은 고칠 수 없으므로 참고로 보이고 실패로 세지 않는다', () => {
    const result = checkText('cols\n  md\n    **굵게**\n  box 가\n', true);
    expect(result.failed).toBe(false);
    expect(result.lines[0]).toMatch(/^참고 MDV5004 /);
    expect(result.lines.at(-1)).toBe('전용 블록 1개, 오류 0건, 경고 0건, 참고 1건');
  });

  it('없는 로컬 이미지를 알린다', () => {
    const text = doc('cols', '  image ./없음.png', '  image ./있음.png');
    const { lines, failed } = checkText(
      text,
      false,
      missingImages(text, (path) => path === './있음.png'),
    );
    expect(failed).toBe(true);
    expect(lines.filter((line) => line.includes('MDV5005'))).toEqual([
      expect.stringMatching(/\(줄 3\).*\.\/없음\.png/),
    ]);
  });

  it('정의 블록의 아직 채우지 않은 $이름은 이미지 경로로 보지 않는다', () => {
    const text = doc('define 카드', 'rows', '  image $그림') + doc('use 카드', '$그림 = ./a.png');
    expect(localImages(text)).toEqual(['./a.png']);
    expect(
      checkText(
        text,
        false,
        missingImages(text, (path) => path === './a.png'),
      ).failed,
    ).toBe(false);
  });
});

it('md 와 표 칸 안의 이미지는 보지 않는다. 안내에도 그렇게 적혀 있다', () => {
  const text = doc('rows', '  md', '    ![x](./없음.png)', '  table', '    | ![x](./없음.png) | 나 |');
  expect(
    checkText(
      text,
      false,
      missingImages(text, () => false),
    ).failed,
  ).toBe(false);
  const guide = readFileSync(new URL('../../../docs/guide/agents.md', import.meta.url), 'utf8');
  expect(guide.split('## 검사가 잡지 못하는 것')[1]).toContain('`md`와 표 칸 안의 없는 이미지');
});

it('안내의 링크는 꾸러미만 설치한 곳에서도 열리는 주소다', () => {
  const guide = readFileSync(new URL('../../../docs/guide/agents.md', import.meta.url), 'utf8');
  const links = [...guide.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1]!);
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) expect(link).toMatch(/^https:\/\//);
});

it('파일이 있는지 볼 이미지는 문서 기준의 경로뿐이다', () => {
  const text = doc(
    'cols',
    '  image ./a.png',
    '  image b%20c.png',
    '  image https://example.com/a.png',
    '  image //example.com/a.png',
    '  image data:image/png;base64,AAAA',
    '  image /images/a.png',
  );
  expect(localImages(text)).toEqual(['./a.png', 'b%20c.png']);
});

it('드라이브 문자로 시작하는 경로는 주소가 아니다. 있는지 본다 (#74)', () => {
  const text = doc('cols', '  image C:/그림/a.png', '  image d:b.png', '  image app://local/a.png');
  expect(localImages(text)).toEqual(['C:/그림/a.png', 'd:b.png']);
});
