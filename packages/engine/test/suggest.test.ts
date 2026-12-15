import { describe, expect, it } from 'vitest';
import { render } from '../src/index';

const draw = (source: string) =>
  render({
    blocks: [{ id: 'b', startLine: 3, source }],
    mode: 'embedded',
  }).blocks[0]!;

describe('진단에 붙이는 문법 힌트', () => {
  it.each([
    ['bxo 요청', 'unknown-line', 'box'],
    ['CIRCLE 값', 'unknown-line', 'circle'],
    ['digamond 값', 'unknown-line', 'diamond'],
    ['conifg', 'unknown-line', 'config'],
    ['/hlep', 'unknown-line', '/help'],
    ['box {pading: 3}', 'unknown-attr', 'padding'],
    ['box\n  font-szie: 3', 'unknown-attr', 'font-size'],
    ['config\nbackgrond: navy', 'unknown-attr', 'background'],
    ['config\nhide: yse', 'bad-value', 'yes'],
    ['box {align: cetner}', 'bad-value', 'center'],
    ['box {fill: ligthblue}', 'bad-value', 'lightblue'],
    ['box {fill:red}', 'bad-attr', 'fill: red'],
    ['box {fill=blue}', 'bad-attr', 'fill: blue'],
    ['box {font_size: 14}', 'bad-attr', 'font-size: 14'],
    ['box {fill blue}', 'bad-attr', 'fill: blue'],
    ['table {haed: 1}\n  | A | B |', 'unknown-attr', 'head'],
    ['cols {widhts: 20% *}\n  box', 'unknown-attr', 'widths'],
    ['title:제목\nbox', 'unknown-line', 'title: 제목'],
    ['style dark {fill: navy}\ncols {each: drak}\n  box', 'unknown-style', 'dark'],
    ['box #a\nbox #target\na -> traget', 'unknown-name', 'target'],
    ['define card\n  box\nuse crad', 'unknown-part', 'card'],
  ])('%s 에서 가까운 표기를 알린다', (source, code, hint) => {
    expect(draw(source).warnings.find((w) => w.code === code)?.message).toContain(`힌트: "${hint}"`);
  });

  it.each([
    ['circle {widths:100}', 'widths:100', 'width: 100'],
    ['circle\n  widths:100', 'widths:100', 'width: 100'],
    ['cols {widths:100}\n  box', 'widths:100', 'widths: 100'],
    ['table {head:1}\n  | A | B |', 'head:1', 'head: 1'],
  ])('형식 힌트를 적용하면 해당 종류에서 경고가 사라진다 (%s)', (source, typo, hint) => {
    expect(draw(source).warnings[0]?.message).toContain('힌트: "' + hint + '"');
    expect(draw(source.replace(typo, hint)).warnings).toEqual([]);
  });

  it('잘못된 연결이 많아도 경고는 모두 남기고 이미 찾은 힌트는 재사용한다', () => {
    const ids = Array.from({ length: 101 }, (_, i) => 'node' + i);
    const source = [
      'rows',
      ...ids.map((id) => '  box #' + id),
      ...ids.map((id, i) => id + ' -> nade' + i),
      'node1 -> nade0',
    ].join('\n');
    const warnings = draw(source).warnings;
    expect(warnings).toHaveLength(ids.length + 1);
    expect(warnings.every((w) => w.code === 'unknown-name')).toBe(true);
    expect(warnings.at(-2)?.message).not.toContain('힌트');
    expect(warnings.at(-1)?.message).toContain('힌트: "node0"');
  });

  it('문서 정의를 잘못 참조해도 오류 번호와 줄을 지킨다', () => {
    const result = render({
      blocks: [
        { id: 'd', source: 'define card\nbox', startLine: 1 },
        { id: 'u', source: 'use crad', startLine: 11 },
      ],
      mode: 'embedded',
    });
    expect(result.blocks[1]!.warnings[0]).toMatchObject({
      line: 11,
      ref: 'MDV4006',
      severity: 'fatal',
      message: expect.stringContaining('힌트: "card"'),
    });
  });

  it('동점, 먼 말, 지나치게 짧거나 긴 이름은 추천하지 않는다', () => {
    for (const source of [
      'box #car\nbox #cat\ncat -> cap',
      '아무거나',
      'b',
      'x'.repeat(10000),
      'box {titl: 제목}',
      'config\nwidht: 30',
    ]) {
      const warnings = draw(source).warnings;
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings.every((w) => !w.message.includes('힌트'))).toBe(true);
    }
  });

  it('원문을 자동으로 고치지 않고 나머지를 같은 그림으로 그린다', () => {
    const block = draw('box 시작 {flll: red}\nbx 누락\nbox 끝');
    expect(block.svg).toEqual(draw('box 시작\nbox 끝').svg);
    expect(block.warnings.map((w) => w.line)).toEqual([3, 4]);
  });
});
