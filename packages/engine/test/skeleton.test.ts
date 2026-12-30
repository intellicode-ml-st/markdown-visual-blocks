import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, findSlots, render, type Measurer } from '../src/index';
import { markEngineVersion } from './engine-version-mark';

const SKELETON = [
  'cols',
  '  box #a 요청',
  '  box #b 처리',
  '  md',
  '    **굵은 글자**와 수식 $x^2$',
  '#a -> #b',
].join('\n');

/** 기대 결과(골든) 비교. 의도한 변경일 때만 UPDATE_GOLDEN=1 로 갱신한다 */
function expectGolden(name: string, svg: string): void {
  const actual = markEngineVersion(svg);
  const path = fileURLToPath(new URL(`./golden/${name}`, import.meta.url));
  if (process.env.UPDATE_GOLDEN === '1') writeFileSync(path, actual);
  // 없으면 조용히 새로 만들지 않는다. 지워진 것을 통과로 보면 안 된다
  expect(existsSync(path), `기대 결과 파일이 없음: ${name}. 의도한 것이면 UPDATE_GOLDEN=1 로 만든다`).toBe(
    true,
  );
  expect(actual).toBe(readFileSync(path, 'utf8'));
}

describe('뼈대 경로: 해석부터 SVG 까지', () => {
  it('단독 빌드의 결과가 기대 결과와 글자 단위로 같다 (AD-D002)', () => {
    const result = render({ blocks: [{ id: 'file', source: SKELETON, startLine: 1 }], mode: 'standalone' });
    const block = result.blocks[0]!;
    expect(block.status).toBe('drawn');
    expectGolden('skeleton.standalone.svg', block.svg!);
  });

  it('SVG 에 엔진의 판(ENGINE_VERSION)을 적는다 (R004)', () => {
    const svg = render({ blocks: [{ id: 'f', source: SKELETON, startLine: 1 }], mode: 'standalone' })
      .blocks[0]!.svg!;
    expect(svg).toContain(`data-mdv-engine="${ENGINE_VERSION}"`);
  });

  it('같은 입력을 두 번 그리면 같은 SVG 가 나온다', () => {
    const input = { blocks: [{ id: 'file', source: SKELETON, startLine: 1 }], mode: 'standalone' as const };
    expect(render(input).blocks[0]!.svg).toBe(render(input).blocks[0]!.svg);
  });

  it('도형 둘, 화살표 하나가 그려지고 화살표는 두 도형 사이에 있다', () => {
    const svg = render({ blocks: [{ id: 'f', source: SKELETON, startLine: 1 }], mode: 'standalone' })
      .blocks[0]!.svg!;
    expect(svg.match(/<rect /g)!.length).toBe(3); // 배경 + 도형 둘
    expect(svg.match(/<polygon /g)!.length).toBe(1);
    expect(svg).toContain('>요청</text>');
    expect(svg).toContain('>처리</text>');
  });

  it('단독 파일의 md 영역은 글자로 그리고 그 줄 번호로 경고한다', () => {
    const block = render({ blocks: [{ id: 'f', source: SKELETON, startLine: 1 }], mode: 'standalone' })
      .blocks[0]!;
    expect(block.slots).toEqual([]);
    expect(block.svg).toContain('**굵은 글자**와 수식 $x^2$');
    expect(block.warnings).toEqual([
      expect.objectContaining({
        code: 'md-plain',
        line: 4,
        severity: 'recoverable',
        // 문서를 명령줄로 변환할 때도 나므로 단독 파일이라고 하지 않는다
        message: 'md 영역을 서식 없이 글자로 표시함.',
      }),
    ]);
  });
});

describe('문서 삽입: 빈자리와 측정기', () => {
  const asked: { slotId: string; width: number }[] = [];
  const measurer: Measurer = {
    measureText: (text, style) => ({ width: text.length * 10, lineHeight: style.fontSize * 1.5 }),
    measureSlot: (slotId, width) => {
      asked.push({ slotId, width });
      return { height: 90 };
    },
  };

  it('md 영역은 그리지 않고 위치와 크기가 적힌 빈자리로 돌려준다 (ADR-004)', () => {
    const block = render({
      blocks: [{ id: 'b7', source: SKELETON, startLine: 8 }],
      measurer,
      mode: 'embedded',
    }).blocks[0]!;
    expect(block.warnings).toEqual([]);
    expect(block.slots).toHaveLength(1);
    const slot = block.slots[0]!;
    expect(slot).toMatchObject({
      slotId: 'b7:0',
      kind: 'md',
      height: 90,
      source: '**굵은 글자**와 수식 $x^2$',
    });
    expect(asked.every((a) => a.slotId === 'b7:0' && a.width === slot.width)).toBe(true);
    expect(block.svg).not.toContain('굵은 글자');
    expect(block.height).toBe(90 + 16 * 2); // 가장 높은 칸 + 위아래 여백
  });

  it('문서 삽입은 테마의 글자색을 따르고 배경을 그리지 않는다. 이미지 저장용은 고정된 색이다 (ADR-015)', () => {
    const blocks = [{ id: 'b7', source: SKELETON, startLine: 8 }];
    const host = render({ blocks, measurer, mode: 'embedded' }).blocks[0]!.svg!;
    expect(host).toContain('stroke="currentColor"');
    expect(host).not.toMatch(/#[0-9a-f]{6}/);
    expect(host.match(/<rect /g)!.length).toBe(2); // 배경 없음, 도형 둘
    const fixed = render({ blocks, measurer, mode: 'embedded', colors: 'fixed' }).blocks[0]!.svg!;
    expect(fixed).toContain('fill="#ffffff"');
    expect(fixed).not.toContain('currentColor');
  });

  it('미리보기 연결부가 쓸 빈자리 원문을 해석만으로 찾는다', () => {
    expect(findSlots([{ id: 'b7', source: SKELETON, startLine: 1 }])).toEqual([
      { blockId: 'b7', slotId: 'b7:0', kind: 'md', source: '**굵은 글자**와 수식 $x^2$', line: 4 },
    ]);
  });
});

describe('오류 피드백 (AD-U002)', () => {
  it('모르는 종류의 줄은 문서 기준 줄 번호로 경고하고 나머지를 그린다', () => {
    const source = SKELETON.replace('box #b 처리', 'bx #b 처리');
    const block = render({ blocks: [{ id: 'b', source, startLine: 21 }], mode: 'standalone' }).blocks[0]!;
    expect(block.status).toBe('drawn');
    expect(block.svg).toContain('>요청</text>');
    const codes = block.warnings.map((w) => [w.code, w.line]);
    expect(codes).toContainEqual(['unknown-line', 23]);
    expect(codes).toContainEqual(['unknown-name', 26]); // b 가 없어져 연결선을 못 그린다
  });

  it('건너뛴 줄 아래에서는 경고를 더 내지 않는다', () => {
    const source = ['colz', '  box 하나', '  nope 둘', 'box 셋'].join('\n');
    const block = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'standalone' }).blocks[0]!;
    expect(block.warnings.map((w) => w.line)).toEqual([1]);
    expect(block.svg).toContain('>셋</text>');
  });

  it('그릴 것이 없으면 그 블록만 실패로 돌려주고 다른 블록은 그린다', () => {
    const result = render({
      blocks: [
        { id: 'x', source: 'nothing here', startLine: 3 },
        { id: 'y', source: 'box 정상', startLine: 9 },
      ],
      mode: 'standalone',
    });
    expect(result.blocks[0]).toMatchObject({ status: 'failed' });
    expect(result.blocks[0]!.warnings.at(-1)).toMatchObject({ code: 'empty', severity: 'fatal' });
    expect(result.blocks[1]).toMatchObject({ status: 'drawn' });
  });

  it('도형 아래에 오브젝트를 두면 경고한다', () => {
    const block = render({
      blocks: [{ id: 'b', source: 'circle 위\n  box 아래', startLine: 1 }],
      mode: 'standalone',
    }).blocks[0]!;
    expect(block.warnings).toEqual([expect.objectContaining({ code: 'no-children', line: 2 })]);
  });

  it('어떤 입력에도 예외를 던지지 않는다', () => {
    for (const source of [
      '',
      '\n\n',
      '->',
      'a ->',
      '  md',
      'cols\n\tbox x',
      'md\n\n\n',
      '#',
      'cols\n  cols\n    cols',
    ]) {
      expect(() => render({ blocks: [{ id: 'z', source, startLine: 0 }], mode: 'embedded' })).not.toThrow();
    }
  });
});
