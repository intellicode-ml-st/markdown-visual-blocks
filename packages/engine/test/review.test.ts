/** 2026-12-10 리뷰에서 나온 결함의 고정 검사 (docs/feedback.md 의 P2-1 ~ P2-4) */
import { describe, expect, it } from 'vitest';
import { render } from '../src/index';

const draw = (sources: string[], mode: 'embedded' | 'standalone' = 'standalone') =>
  render({
    blocks: sources.map((source, i) => ({ id: `b${i}`, source, startLine: 1 + i * 20 })),
    mode,
    document: true,
  }).blocks;
const refs = (block: { warnings: { ref: string }[] }): string[] => block.warnings.map((w) => w.ref);

describe('표', () => {
  it('table 줄에 적은 .스타일이 표의 틀에 적용된다', () => {
    const [plain] = draw(['table\n  | 가 | 나 |\n  | 1 | 2 |']);
    const [styled] = draw(['style fancy {fill: red}\ntable .fancy\n  | 가 | 나 |\n  | 1 | 2 |']);
    expect(refs(styled!)).toEqual([]);
    // 같은 스타일을 상자에 적었을 때의 채움색이 표의 틀에도 칠해진다
    const [box] = draw(['style fancy {fill: red}\nbox .fancy 가']);
    const fill = /<rect [^>]*fill="(#[0-9a-f]{6})" stroke=/.exec(box!.svg!)![1]!;
    expect(plain!.svg).not.toContain(`fill="${fill}"`);
    expect(styled!.svg).toContain(`width="768" height="87.2" fill="${fill}"`);
  });

  it('위로 합친 칸이 옆 칸들보다 높으면 옆 칸들이 행의 높이를 나눠 채운다', () => {
    const source = 'table\n  | $긴 | 가 |\n  | ^ | 나 |\n---\n$긴 = """\n한\n둘\n셋\n넷\n다섯\n여섯\n"""';
    const [block] = draw([source]);
    expect(refs(block!)).toEqual([]);
    const svg = block!.svg!;
    const frame = /<rect x="16" y="16" width="768" height="([\d.]+)" fill="none"/.exec(svg);
    expect(frame).not.toBeNull();
    const height = Number(frame![1]);
    // 오른쪽 두 칸 사이의 가로선이 틀의 한가운데에 온다. 아래에 빈 띠가 없다
    const divider = /<line x1="400" y1="([\d.]+)" x2="784" y2="\1"/.exec(svg);
    expect(divider).not.toBeNull();
    expect(Number(divider![1])).toBeCloseTo(16 + height / 2, 1);
  });
});

describe('조각', () => {
  it('조각 안의 이름은 바깥의 같은 이름과 겹치지 않는다', () => {
    const [block] = draw(['define card\n  box #a 가\nbox #a 밖\nuse card']);
    expect(refs(block!)).toEqual([]);
    expect(block!.status).toBe('drawn');
  });

  it('서로 다른 조각의 같은 이름도 겹치지 않는다', () => {
    const [block] = draw(['define 하나\n  box #a 가\ndefine 둘\n  box #a 나\nuse 하나\nuse 둘']);
    expect(refs(block!)).toEqual([]);
  });

  it('같은 범위에서 겹치는 이름은 여전히 경고한다', () => {
    expect(refs(draw(['box #a 가\nbox #a 나'])[0]!)).toContain('MDV4001');
    expect(refs(draw(['define card\n  box #a 가\n  box #a 나\nuse card'])[0]!)).toContain('MDV4001');
  });
});

describe('문서 설정과 블록의 증감 표기', () => {
  const sizes = (svg: string | undefined): string[] =>
    // 그림 전체의 기본 크기(맨 앞)는 빼고, 글자에 적힌 크기만 본다
    [...(svg ?? '').matchAll(/font-size="([\d.]+)"/g)].map((m) => m[1]!).slice(1);

  it('블록 맨 위의 증감은 설정값을 기준으로 한다', () => {
    const blocks = draw([
      'config\nfont-size: 20',
      'font-size: +2\nbox 가',
      'font-size: -4\nbox 가',
      'box 가',
    ]);
    expect(sizes(blocks[1]!.svg)).toEqual(['22']);
    expect(sizes(blocks[2]!.svg)).toEqual(['16']);
    expect(sizes(blocks[3]!.svg)).toEqual(['20']);
  });

  it('설정에 그 값이 없으면 엔진 기본값이 기준이다', () => {
    const [, block] = draw(['config\ngap: 20', 'font-size: +2\nbox 가']);
    const [alone] = draw(['font-size: +2\nbox 가']);
    expect(sizes(block!.svg)).toEqual(sizes(alone!.svg));
  });

  it('블록에 값을 그대로 적으면 설정을 덮어쓴다', () => {
    const [, block] = draw(['config\nfont-size: 20', 'font-size: 12\nbox 가']);
    expect(sizes(block!.svg)).toEqual(['12']);
  });
});
