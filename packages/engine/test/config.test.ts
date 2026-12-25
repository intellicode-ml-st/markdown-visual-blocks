import { describe, expect, it } from 'vitest';
import { findSlots, render, type SourceBlock } from '../src/index';

const doc = (...sources: string[]): SourceBlock[] =>
  sources.map((source, i) => ({ id: `b${i}`, source, startLine: i * 100 + 1 }));
const draw = (blocks: SourceBlock[], extra: Partial<Parameters<typeof render>[0]> = {}) =>
  render({ blocks, mode: 'embedded', colors: 'fixed', ...extra }).blocks.map((b) => ({
    ...b,
    codes: b.warnings.map((w) => [w.code, w.line]),
  }));

describe('문서 설정 블록 (config)', () => {
  it('설정의 값은 문서의 모든 블록에 기본으로 깔린다. 블록에 적은 것이 이긴다', () => {
    const [config, a, b] = draw(doc('config\nfill: lightyellow\ngap: 4', 'box 가', 'fill: navy\nbox 나'));
    // 설정 블록은 원문 그대로 보인다. hide: yes 를 적으면 숨기고, 그 값은 다른 블록에 깔리지 않는다
    expect(config).toMatchObject({ status: 'source', warnings: [] });
    const [hidden, other] = draw(doc('config\nhide: yes\nfill: lightyellow', 'box 가'));
    expect(hidden).toMatchObject({ status: 'hidden', warnings: [] });
    expect(other).toMatchObject({ status: 'drawn', warnings: [] });
    expect(a!.svg).toContain('fill="#fff6c9"');
    expect(b!.svg).toContain('fill="#1f3a5f"');
    expect(b!.svg).not.toContain('#fff6c9');
    expect(a!.dependsOn).toEqual(['b0']);
  });

  it('설정 블록은 문서의 어디에 있어도 된다', () => {
    const [a] = draw(doc('box 가', 'config\nfill: lightyellow'));
    expect(a!.svg).toContain('fill="#fff6c9"');
  });

  it('설정 블록의 스타일은 모든 블록이 쓴다. 블록 안에서 다시 정의하면 블록의 것이 이긴다', () => {
    const [, a, b, c] = draw(
      doc(
        'config\nstyle head {fill: navy}\nstyle key\n  fill: lightgray',
        'cols {each: head}\n  text 가\n  text 나',
        'box .key 다',
        'style key {fill: lightred}\nbox .key 라',
      ),
    );
    expect([a!.codes, b!.codes, c!.codes]).toEqual([[], [], []]);
    expect(a!.svg!.match(/fill="#1f3a5f"/g)!.length).toBe(2);
    expect(b!.svg).toContain('fill="#d3d3d3"');
    expect(c!.svg).toContain('fill="#f8d7da"');
  });

  it('설정 블록의 스타일에 적은 each 는 설정 블록의 그 줄에 경고하고 다른 블록에 넘기지 않는다', () => {
    for (const config of [
      'config\nstyle accent {fill: red}\nstyle parent {each: accent}',
      'config\nstyle accent {fill: red}\nstyle parent\n  each: accent',
    ]) {
      const [head, use] = draw(doc(config, 'cols .parent\n  box A'));
      expect(head!.codes, config).toEqual([['unknown-attr', 3 + (config.includes('  each') ? 1 : 0)]]);
      expect(use!.codes, config).toEqual([]);
      expect(use!.svg).not.toContain('#d9534f');
    }
  });

  it('설정 블록에서도 덮어쓴 each 줄마다 경고한다', () => {
    const [head] = draw(doc('config\nstyle p {each: 가}\nstyle p\n  each: 나\n  each: 다', 'box .p 가'));
    expect(head!.codes).toEqual([
      ['unknown-attr', 2],
      ['duplicate-style', 3],
      ['unknown-attr', 4],
      ['unknown-attr', 5],
    ]);
  });

  it('사용 블록에도 설정이 적용된다', () => {
    const [, , use] = draw(doc('config\nfill: lightyellow', 'define 양식\nbox $값', 'use 양식\n$값 = 가'));
    expect(use!.svg).toContain('fill="#fff6c9"');
    expect(use!.dependsOn).toEqual(['b1', 'b0']);
  });

  it('둘째 설정 블록은 경고하고 쓰지 않는다', () => {
    const [first, second, a] = draw(doc('config\nfill: lightyellow', 'config\nfill: navy', 'box 가'));
    expect(first!.status).toBe('source');
    expect(second).toMatchObject({ status: 'failed', codes: [['duplicate-config', 101]] });
    expect(a!.svg).toContain('fill="#fff6c9"');
  });

  it('설정에 쓸 수 없는 키와 줄은 설정 블록에 경고하고 다른 블록에는 영향을 주지 않는다', () => {
    const [config, a] = draw(doc('config\ntitle: 제목\nbox 가\nfill: lightyellow', 'box 나'));
    expect([...config!.codes].sort((x, y) => Number(x[1]) - Number(y[1]))).toEqual([
      ['unknown-attr', 2],
      ['bad-config-line', 3],
    ]);
    expect(a!.codes).toEqual([]);
    expect(a!.svg).toContain('fill="#fff6c9"');
  });

  it('빈자리 찾기도 설정의 스타일을 안다', () => {
    const slots = findSlots(doc('config\nstyle note {fill: lightyellow}', 'cols\n  md .note\n    글'));
    expect(slots.map((s) => s.source)).toEqual(['글']);
  });
});

describe('문서의 블록을 이미지로 (블록 이미지 저장)', () => {
  it('document 를 알리면 단독 방식에서도 정의, 사용, 설정을 쓴다', () => {
    const blocks = doc('config\nfill: lightyellow', 'define 양식\nbox $값', 'use 양식\n$값 = 가');
    const [, , use] = draw(blocks, { mode: 'standalone', document: true, colors: undefined });
    expect(use!.status).toBe('drawn');
    expect(use!.svg).toContain('>가</text>');
    expect(use!.svg).toContain('fill="#fff6c9"');
    expect(draw(blocks, { mode: 'standalone' })[2]!.codes).toEqual([['no-ref-standalone', 201]]);
  });
});

describe('단독 빌드의 이미지', () => {
  const source = 'cols\n  image ./a.png @50%\n  box 설명';
  const one = (images?: Parameters<typeof render>[0]['images']) =>
    draw(doc(source), { mode: 'standalone', ...(images ? { images } : {}) })[0]!;

  it('바깥이 읽어 준 이미지는 그림에 넣고 높이는 비율을 따른다', () => {
    const block = one({ './a.png': { href: 'data:image/png;base64,AAAA', width: 200, height: 100 } });
    expect(block.codes).toEqual([]);
    expect(block.svg).toContain(
      '<image href="data:image/png;base64,AAAA" x="16" y="16" width="372" height="186"',
    );
  });

  it('읽지 못한 이미지와 웹 주소는 자리만 표시하고 경고한다', () => {
    expect(one({ './a.png': null }).codes).toEqual([['image-not-found', 2]]);
    const remote = draw(doc('image https://example.com/a.png'), { mode: 'standalone', images: {} })[0]!;
    expect(remote.codes).toEqual([['image-remote', 1]]);
    expect(remote.svg).toContain('stroke-dasharray="6 4"');
  });

  it('이미지 표를 넘기지 않으면 전처럼 자리만 표시한다', () => {
    expect(one().codes).toEqual([['image-standalone', 2]]);
  });

  it('채운 경로의 경고는 image 줄이 아니라 값을 적은 줄에 난다 (#74)', () => {
    const filled =
      'define 카드\n  image $그림\ncols\n  use 카드\n    $그림 = ./a.png\n  use 카드\n    $그림 = https://example.com/b.png';
    const codes = draw(doc(filled), { mode: 'standalone', images: {} })[0]!.codes;
    expect(codes).toEqual([
      ['image-not-found', 5],
      ['image-remote', 7],
    ]);
  });
});

describe('/help', () => {
  it('종류마다 예제와 그 그림을 돌려준다', () => {
    const [block] = draw(doc('/help'));
    expect(block!.status).toBe('help');
    const kinds = block!.help!.examples.map((e) => e.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'rows',
        'cols',
        'box',
        'round',
        'circle',
        'diamond',
        'text',
        'group',
        'image',
        'md',
      ]),
    );
    for (const example of block!.help!.examples) {
      expect(example.svg, example.kind).toMatch(/^<svg /);
      expect(example.source.split(/\s/)[0]).toBe(example.kind);
    }
    expect(block!.help!.summary).toContain('style 이름');
  });

  it('/help 뒤에 다른 줄이 있으면 안내가 아니다', () => {
    expect(draw(doc('/help\nbox 가'))[0]!.status).not.toBe('help');
  });
});
