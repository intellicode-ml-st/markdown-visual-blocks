import { describe, expect, it } from 'vitest';
import { render } from '../src/index';

function draw(source: string, mode: 'embedded' | 'standalone' = 'embedded') {
  const block = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode, colors: 'fixed' }).blocks[0]!;
  return { block, svg: block.svg ?? '', codes: block.warnings.map((w) => [w.code, w.line]) };
}

describe('칸의 경계, 빈틈, 배경 (확인 지점 2의 요청)', () => {
  it('divider 를 적으면 칸 사이에 경계선을 긋는다. 간격의 한가운데다', () => {
    const { svg, codes } = draw('cols {divider: solid}\n  md\n    가\n  md\n    나\n  md\n    다');
    expect(codes).toEqual([]);
    const lines = [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(lines.map((m) => Number(m[1]))).toEqual([16 + 240 + 12, 16 + 240 + 24 + 240 + 12]);
    expect(lines.every((m) => m[1] === m[3] && Number(m[2]) === 16)).toBe(true);
  });

  it('rows 의 경계선은 가로로 긋는다. 안쪽 영역도 물려받고 none 으로 끈다', () => {
    const { svg } = draw('rows {divider: dashed}\n  md\n    가\n  cols\n    md\n      나\n    md\n      다');
    expect(svg.match(/<line /g)!.length).toBe(2);
    expect(svg).toContain('stroke-dasharray="6 4"');
    const off = draw(
      'rows {divider: dashed}\n  md\n    가\n  cols {divider: none}\n    md\n      나\n    md\n      다',
    );
    expect(off.svg.match(/<line /g)!.length).toBe(1);
  });

  it('블록에 적은 divider 는 블록 안의 모든 영역이 쓴다', () => {
    expect(draw('divider: solid\ncols\n  md\n    가\n  md\n    나').svg.match(/<line /g)!.length).toBe(1);
  });

  it('gap: 0 이면 칸이 빈틈 없이 붙는다', () => {
    const { block } = draw('cols {gap: 0}\n  md\n    가\n  md\n    나');
    const [a, b] = block.slots;
    expect(a!.x + a!.width).toBe(b!.x);
  });

  it('영역에 border 를 적으면 그 칸의 테두리를, fill 을 적으면 배경을 그린다', () => {
    const { svg, block } = draw(
      'cols {border: solid, gap: 0}\n  md {fill: lightyellow}\n    가\n  box 높은 칸 {height: 120}',
    );
    // 바깥 테두리는 cols 전체, 배경은 md 의 내용 높이가 아니라 칸 전체다
    expect(svg).toContain('<rect x="16" y="16" width="768" height="120" fill="none" stroke="#333333"');
    expect(svg).toContain('<rect x="16" y="16" width="384" height="120" fill="#fff6c9"/>');
    expect(block.slots[0]).toMatchObject({ color: '#222222' });
  });

  it('어두운 배경의 칸에는 밝은 글자색을 알려 준다. 배경이 없으면 알려 주지 않는다', () => {
    const { block } = draw('cols\n  md {fill: navy}\n    가\n  md\n    나');
    expect(block.slots[0]!.color).toBe('#ffffff');
    expect(block.slots[1]!.color).toBeUndefined();
  });

  it('영역의 padding 은 내용을 칸의 가장자리에서 띄운다', () => {
    const { block } = draw('cols {gap: 0}\n  md {padding: 10 20, fill: lightgray}\n    가\n  md\n    나');
    const [a, b] = block.slots;
    expect(a).toMatchObject({ x: 16 + 20, width: 384 - 40 });
    expect(b).toMatchObject({ x: 400, width: 384 });
    expect(block.height).toBe(16 + 10 + a!.height + 10 + 16);
  });

  it('표처럼: 바깥 테두리, 경계선, 빈틈 없는 칸, 머리 칸의 배경', () => {
    const source = [
      'rows {border: solid, divider: solid, gap: 0}',
      '  cols',
      '    text 항목 {fill: lightgray}',
      '    text 내용 {fill: lightgray}',
      '  cols',
      '    text 기한',
      '    md {padding: 8}',
      '      **3주**',
    ].join('\n');
    const { svg, codes, block } = draw(source);
    expect(codes).toEqual([]);
    expect(svg.match(/<line /g)!.length).toBe(3); // 가로 하나, 줄마다 세로 하나
    expect(svg.match(/fill="#d3d3d3"/g)!.length).toBe(2);
    expect(block.status).toBe('drawn');
  });

  it('블록 전체의 배경색은 background 로 적는다. 그 위의 선과 글자는 읽히는 색이 된다', () => {
    const host = render({
      blocks: [
        {
          id: 'b',
          source: 'background: navy\ncols\n  box #a 가\n  md\n    나\n  md {fill: white}\n    다',
          startLine: 1,
        },
      ],
      mode: 'embedded',
    }).blocks[0]!;
    expect(host.warnings).toEqual([]);
    expect(host.svg).toContain(`<rect x="0" y="0" width="800" height="${host.height}" fill="#1f3a5f"/>`);
    expect(host.svg).toContain('fill="none" stroke="#ffffff"');
    expect(host.svg).toContain('fill="#ffffff">가</text>');
    expect(host.svg).not.toContain('currentColor');
    expect(host.slots.map((s) => s.color)).toEqual(['#ffffff', '#222222']);
    const light = draw('background: lightyellow\nbox 가').svg;
    expect(light).toContain('fill="#fff6c9"/>');
    expect(light).toContain('fill="#222222">가</text>');
    expect(draw('background: sunny\nbox 가').codes).toEqual([['bad-value', 1]]);
  });

  it('단독 파일에서도 같은 구조로 그린다', () => {
    const { svg } = draw('cols {divider: dotted}\n  md {fill: navy}\n    가\n  md\n    나', 'standalone');
    expect(svg).toContain('stroke-dasharray="2 3"');
    expect(svg).toContain('fill="#ffffff">가</text>');
  });
});

describe('채움색 위에 놓인 것의 색', () => {
  const host = (source: string): string =>
    render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'embedded', colors: 'host' }).blocks[0]!.svg!;

  it('채움색이 있는 도형 안의 글자와 선은 테마가 아니라 그 색 위에서 읽히는 색을 쓴다', () => {
    const svg = host('box {fill: lightyellow}\n  text 제목\n  box 안쪽');
    expect(svg).not.toContain('fill="currentColor">제목');
    expect(svg).toContain('fill="#222222">제목</text>');
    // 안쪽 상자의 테두리도 밝은 채움색 위에서 보이는 색이다
    expect(svg.match(/stroke="#333333"/g)!.length).toBe(1);
    // 채움색을 적은 도형 자신의 테두리는 전처럼 테마를 따른다
    expect(svg).toContain('fill="#fff6c9" stroke="currentColor"');
    const dark = host('box {fill: navy}\n  text 제목');
    expect(dark).toContain('fill="#ffffff">제목</text>');
  });

  it('채움색이 없으면 전처럼 테마를 따른다', () => {
    expect(host('box\n  text 제목')).toContain('fill="currentColor">제목</text>');
  });
});
