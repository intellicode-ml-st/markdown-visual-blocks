import { describe, it, expect } from 'vitest';
import { render } from '../src';
const renderAll = (...sources: string[]) =>
  render({
    mode: 'embedded',
    colors: 'fixed',
    blocks: sources.map((source, i) => ({ source, id: String(i), startLine: 1 })),
  }).blocks;
const pair = 'cols {gap:120}\n  box #a 왼쪽\n  box #b 오른쪽\n';
const draw = (s: string) => renderAll(pair + s)[0]!;
describe('연결선과 라벨', () => {
  it('같은 스타일을 두 곳에서 골라 쓰고 오른쪽 스타일과 직접 속성을 우선한다', () => {
    const b = draw(
      '.공통 .점 #a<->#b {stroke:red}: .공통 .굵게 "오류 ${코드}: {기호}" {color:navy}\nstyle 공통 {stroke:green,border:solid,color:red,font-size:17}\nstyle 점 {border:dotted,stroke:blue}\nstyle 굵게 {font-weight:bold,color:green}\n---\n$코드=42',
    );
    expect(b.warnings).toEqual([]);
    expect(b.svg).toMatch(/<line [^>]*stroke="#d9534f"[^>]*stroke-dasharray="2 3"/);
    expect(b.svg!.match(/<polygon [^>]*fill="#d9534f"/g)).toHaveLength(2);
    expect(b.svg).toMatch(
      /<text [^>]*font-size="17"[^>]*font-weight="bold"[^>]*fill="#1f3a5f">오류 42: {기호}/,
    );
  });
  it('선 스타일은 라벨에 영향을 주지 않는다', () => {
    const b = draw('style 혼합 {color:red,stroke:green,border:dashed}\n.혼합 #a -- #b : ".혼합 @auto"');
    expect(b.warnings).toEqual([]);
    expect(b.svg).toContain('stroke-dasharray="6 4"');
    expect(b.svg).toContain('fill="#222222">.혼합 @auto');
    expect(b.svg).not.toContain('<polygon');
  });
  it('선이 없어도 라벨은 남는다', () => {
    const b = draw('#a -> #b {border:none} : "가격 \\$100" {font-size:+2}');
    expect(b.warnings).toEqual([]);
    expect(b.svg).not.toMatch(/<line |<polygon/);
    expect(b.svg).toContain('font-size="14" fill="#222222">가격 $100');
  });
  it('선 뒤 스타일, 다른 쪽 속성과 잘못된 값은 경고하며 나머지를 그린다', () => {
    const b = draw(
      '#a -> #b .선 : 실패\n.없음 #a->#b {color:blue,border:x,stroke:y} : 성공 {stroke:red,font-size:x,font-weight:x,color:x}',
    );
    expect(b.warnings.map((w) => w.code).sort()).toEqual(
      [
        'bad-connection',
        'unknown-style',
        'unknown-attr',
        'unknown-attr',
        ...Array(5).fill('bad-value'),
      ].sort(),
    );
    expect(b.svg).toContain('>성공</text>');
    expect(b.svg).not.toContain('실패');
  });
  it('문서 정의의 라벨과 공유 스타일을 여러 번 채운다', () => {
    const result = renderAll(
      'config\nstyle 선 {stroke:blue}',
      'define 틀\n' + pair + '.선 #a->#b: "승인 $값"',
      'use 틀\n$값=$다음',
      'use 틀\n$값=완료',
      'use 틀',
    );
    for (const [i, label] of ['$값', '$다음', '완료', '$값'].entries()) {
      const b = result[i + 1]!;
      expect(b.svg).toContain('>승인 ' + label + '</text>');
      expect(b.svg).toContain('stroke="#337ab7"');
      expect(b.warnings.map((w) => w.code)).toEqual(i === 3 ? ['missing-value'] : []);
    }
  });
  it.each([pair, 'rows {gap:110}\n  box #a\n  box #b\n', 'cols\n  box #a\n  rows\n    box 위\n    box #b\n'])(
    '크게 쓴 글은 선에서 더 멀리 둔다 (%s)',
    (start) => {
      const pos = (extra: string) => {
        const b = renderAll(start + '#a->#b: 값' + extra)[0]!;
        expect(b.warnings).toEqual([]);
        const [, x, y] = /<text x="([^"]+)" y="([^"]+)" [^>]*>값</.exec(b.svg!)!;
        return [Number(x), Number(y)];
      };
      const small = pos(''),
        big = pos(' {font-size:28}');
      expect(Math.hypot(big[0]! - small[0]!, big[1]! - small[1]!)).toBeGreaterThan(6);
    },
  );
});
