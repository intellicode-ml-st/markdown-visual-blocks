import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../src/kinds';
import type { AstNode } from '../src/model';
import { findSlots, render, type SourceBlock } from '../src/index';
import { parse } from '../src/stages/parse';
import { resolve } from '../src/stages/resolve';

const registry = createDefaultRegistry();
const doc = (...sources: string[]): SourceBlock[] =>
  sources.map((source, i) => ({ id: `b${i}`, source, startLine: i * 100 + 1 }));
const draw = (source: string) => {
  const block = render({ blocks: doc(source), mode: 'standalone' }).blocks[0]!;
  return { ...block, codes: block.warnings.map((w) => [w.code, w.line]) };
};
/** 풀린 뒤의 모양을 한눈에 보는 글 */
const shape = (node: AstNode): string =>
  node.children.length > 0
    ? `${node.kind}${node.size ? `@${node.size}` : ''}(${node.children.map(shape).join(' ')})`
    : `${node.text || node.kind}${node.size ? `@${node.size}` : ''}`;
const tree = (source: string): string => {
  const [block] = resolve([parse(doc(source)[0]!, registry)], registry);
  return block!.roots.map(shape).join(' ');
};

describe('표 (table)', () => {
  it('한 줄에 한 행을 적으면 rows, cols, text 로 풀린다', () => {
    expect(tree('table\n  | 가 | 나 |\n  | 다 | 라 |')).toBe('rows(cols(가@50% 나@50%) cols(다@50% 라@50%))');
    const block = draw('table\n  | 가 | 나 |\n  | 다 | 라 |');
    expect(block.codes).toEqual([]);
    // 바깥 테두리와 칸 사이의 선
    expect(block.svg!.match(/<line /g)!.length).toBe(3);
  });

  it('열 폭은 widths 에 한 번만 적는다. * 는 남는 폭을 나눈다', () => {
    expect(tree('table {widths: 20% * *}\n  | 가 | 나 | 다 |')).toBe('cols(가@20% 나@40% 다@40%)');
    expect(draw('table {widths: 120 *}\n  | 가 | 나 |').codes).toEqual([['bad-value', 1]]);
  });

  it('줄 끝의 | 는 없어도 되고, 글자 | 는 \\| 로 적는다', () => {
    expect(tree('table\n  | a \\| b | c')).toBe('cols(a | b@50% c@50%)');
  });

  it('< 는 왼쪽 칸과, ^ 는 위 칸과 합친다', () => {
    const source = [
      'table',
      '  | 구분 | 1분기 | < |',
      '  | ^ | 목표 | 실적 |',
      '  | 매출 | 100 | 104 |',
    ].join('\n');
    expect(tree(source)).toBe(
      'rows(cols(구분@33.3333% rows@66.6667%(1분기 cols(목표@50% 실적@50%))) cols(매출@33.3333% 100@33.3333% 104@33.3333%))',
    );
    expect(draw(source).codes).toEqual([]);
  });

  it('합칠 칸이 없거나 줄로 나눌 수 없는 모양이면 합치기를 무시하고 알린다', () => {
    expect(draw('table\n  | < | 가 |\n  | 나 | 다 |').codes).toEqual([['table-merge', 2]]);
    // 바람개비 모양: 어느 줄로도 끝까지 가를 수 없다
    const pinwheel = ['table', '  | a | < | b |', '  | c | d | ^ |', '  | ^ | e | < |'].join('\n');
    const block = draw(pinwheel);
    expect(block.codes).toEqual([['table-merge', 1]]);
    expect(block.status).toBe('drawn');
  });

  it('칸 수가 모자란 행은 빈 칸으로 채우고 그 줄에 경고한다', () => {
    const block = draw('table\n  | 가 | 나 | 다 |\n  | 라 |');
    expect(block.codes).toEqual([['table-ragged', 3]]);
    expect(tree('table\n  | 가 | 나 |\n  | 라 |')).toContain('cols(라@50% text@50%)');
  });

  it('head 는 머리 행을 굵은 글자와 연한 배경으로 그린다. head-style 을 적으면 그 스타일만 쓴다', () => {
    const plain = draw('table {head: 1}\n  | 항목 | 값 |\n  | 가 | 나 |').svg!;
    expect(plain.match(/font-weight="bold"/g)!.length).toBe(2);
    expect(plain.match(/fill="#d3d3d3"/g)!.length).toBe(2);
    const styled = draw(
      'style h {fill: navy}\ntable {head: 1, head-style: h}\n  | 항목 | 값 |\n  | 가 | 나 |',
    ).svg!;
    expect(styled).not.toContain('font-weight="bold"');
    expect(styled.match(/fill="#1f3a5f"/g)!.length).toBe(2);
    expect(draw('table {head: 1, head-style: 없음}\n  | 가 |').codes).toEqual([['unknown-style', 1]]);
  });

  it('칸의 맨 앞 .이름 은 그 칸의 스타일이다. 정의의 위치는 표의 뒤여도 된다', () => {
    const block = draw('table\n  | 가 | .warn 나 |\n  | .env 파일 | 다 |\nstyle warn {fill: lightred}');
    expect(block.codes).toEqual([]);
    expect(block.svg!.match(/fill="#f8d7da"/g)!.length).toBe(1);
    expect(block.svg).toContain('>.env 파일</text>');
  });

  it('칸의 내용이 $이름 이고 아래에 "이름: 오브젝트" 가 있으면 그 오브젝트를 넣는다', () => {
    const source = [
      'table',
      '  | 화면 | 설명 |',
      '  | $그림 | $글 |',
      '  $그림 = image ./a.png',
      '  $글 = md',
      '    **굵게**',
      '    둘째 줄',
    ].join('\n');
    expect(tree(source)).toBe('rows(cols(화면@50% 설명@50%) cols(./a.png@50% md@50%))');
    const slots = findSlots(doc(source));
    expect(slots.map((s) => [s.kind, s.source, s.slotId, s.line])).toEqual([
      ['image', './a.png', 'b0:0', 4],
      ['md', '**굵게**\n둘째 줄', 'b0:1', 5],
    ]);
  });

  it('아래에 정의가 없는 $이름 칸은 보통의 자리다. 쓰이지 않은 정의는 알린다', () => {
    const block = draw('table\n  | $제목 | 가 |\n  $남음 = box 나\n---\n$제목 = 채운 값');
    expect(block.svg).toContain('>채운 값</text>');
    expect(block.codes).toEqual([['unused-value', 3]]);
  });

  it('표에 적은 이름과 크기, 색은 바깥 틀이 갖는다', () => {
    const block = draw('cols\n  table #t @30% {stroke: red}\n    | 가 |\n  box #b 나\n#t -> #b');
    expect(block.codes).toEqual([]);
    expect(block.svg).toContain('stroke="#d9534f"');
  });

  it('행이 없는 표와 모르는 줄은 알린다', () => {
    expect(draw('table').codes).toEqual([['table-empty', 1]]);
    expect(draw('table\n  | 가 |\n  이건 뭔가').codes).toEqual([['unknown-line', 3]]);
  });
});

describe('rows 와 cols 의 widths', () => {
  it('rows 에 적으면 아래의 cols 마다, cols 에 적으면 그 자식에 적용한다', () => {
    expect(
      tree(
        'rows {widths: 30% * 20%}\n  cols\n    text 가\n    text 나\n    text 다\n  cols\n    text 라\n    text 마 @50%',
      ),
    ).toBe('rows(cols(가@30% 나 다@20%) cols(라@30% 마@50%))');
    expect(tree('cols {widths: 120 *}\n  box 가\n  box 나')).toBe('cols(가@120 나)');
    expect(draw('cols {widths: 넓게}\n  box 가').codes).toEqual([['bad-value', 1]]);
  });
});
