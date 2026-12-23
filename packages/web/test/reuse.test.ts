import { render, type BlockResult, type SourceBlock } from '@mdv/engine';
import { describe, expect, it } from 'vitest';
import { createReuse, fragmentSignature, usesReference, type ReuseInput } from '../src/reuse';

function setup() {
  const calls: string[][] = [];
  const renderBlocks = (blocks: SourceBlock[]): BlockResult[] => {
    calls.push(blocks.map((b) => b.id));
    return render({ blocks, mode: 'embedded' }).blocks;
  };
  const reuse = createReuse();
  const run = (inputs: ReuseInput[], force?: Set<string>) => reuse.run(inputs, renderBlocks, force);
  return { calls, run, reuse };
}
const block = (id: string, source: string, startLine = 1, fragments = ''): ReuseInput => ({
  id,
  source,
  startLine,
  fragments,
});

const DEFINE = 'define 양식\ncols\n  box $제목\n  md $내용';
const USE = 'use 양식\n$제목 = 가\n$내용 = 나';

describe('결과 재사용 (단계 6의 완료 기준: 고치지 않은 블록은 엔진을 다시 부르지 않는다)', () => {
  it('같은 입력으로 다시 돌면 엔진을 부르지 않는다', () => {
    const { calls, run } = setup();
    const doc = [block('a', 'box 가'), block('b', 'cols\n  box 나\n  box 다', 10)];
    const first = run(doc);
    expect(calls).toEqual([['a'], ['b']]);
    const second = run(doc);
    expect(calls).toHaveLength(2);
    expect(second).toEqual(first);
  });

  it('블록 하나만 고치면 그 블록만 엔진에 간다', () => {
    const { calls, run } = setup();
    run([block('a', 'box 가'), block('b', 'box 나', 10), block('c', 'box 다', 20)]);
    calls.length = 0;
    const results = run([block('a', 'box 가'), block('b', 'box 나나', 10), block('c', 'box 다', 20)]);
    expect(calls).toEqual([['b']]);
    expect(results.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(results[1]!.svg).toContain('나나');
  });

  it('위에 줄이 끼어들어 위치만 바뀌면 다시 그리지 않고 번호와 경고의 줄만 옮긴다', () => {
    const { calls, run } = setup();
    const source = 'cols\n  md\n    글\n  bx 모름';
    const [before] = run([block('b10', source, 11, '<p>글</p>')]);
    expect(before!.warnings.map((w) => w.line)).toEqual([14]);
    calls.length = 0;
    const [after] = run([block('b13', source, 14, '<p>글</p>')]);
    expect(calls).toEqual([]);
    expect(after!.id).toBe('b13');
    expect(after!.warnings.map((w) => w.line)).toEqual([17]);
    expect(after!.slots.map((s) => s.slotId)).toEqual(['b13:0']);
    expect(after!.svg).toBe(before!.svg);
  });

  it('원문이 같아도 호스트가 그린 조각이 달라지면 다시 그린다', () => {
    const { calls, run } = setup();
    run([block('a', 'md\n  글', 1, '<p>글</p>')]);
    run([block('a', 'md\n  글', 1, '<p>글</p><p>수식</p>')]);
    expect(calls).toHaveLength(2);
  });

  it('정의와 사용 블록은 한 묶음이다. 사용 블록 하나를 고치면 묶음만 다시 그린다', () => {
    const { calls, run } = setup();
    const doc = (title: string) => [
      block('p', 'box 무관'),
      block('d', DEFINE, 10),
      block('u', USE.replace('가', title), 20),
    ];
    const first = run(doc('가'));
    expect(calls).toEqual([['d', 'u'], ['p']]);
    expect(first[2]!.dependsOn).toEqual(['d']);
    calls.length = 0;
    const second = run(doc('바뀜'));
    expect(calls).toEqual([['d', 'u']]);
    expect(second[2]!.svg).toContain('바뀜');
    expect(second[0]).toEqual(first[0]);
  });

  it('묶음의 위치만 바뀌면 다시 그리지 않고 참조하는 블록 번호도 옮긴다', () => {
    const { calls, run } = setup();
    run([block('b0', DEFINE, 1), block('b9', USE, 10)]);
    calls.length = 0;
    const [, use] = run([block('b3', DEFINE, 4), block('b12', USE, 13)]);
    expect(calls).toEqual([]);
    expect(use!.dependsOn).toEqual(['b3']);
    expect(use!.slots.every((s) => s.slotId.startsWith('b12:'))).toBe(true);
  });

  it('force 에 든 블록은 기억을 쓰지 않는다. 다른 블록은 그대로다', () => {
    const { calls, run } = setup();
    const doc = [block('a', 'box 가'), block('b', 'box 나', 10)];
    run(doc);
    calls.length = 0;
    run(doc, new Set(['b']));
    expect(calls).toEqual([['b']]);
  });

  it('문서에서 사라진 블록의 기억은 버린다', () => {
    const { calls, run } = setup();
    run([block('a', 'box 가'), block('b', 'box 나', 10)]);
    run([block('a', 'box 가')]);
    calls.length = 0;
    run([block('a', 'box 가'), block('b', 'box 나', 10)]);
    expect(calls).toEqual([['b']]);
  });

  it('내용이 같은 블록 둘은 한 번만 그린다', () => {
    const { calls, run } = setup();
    const results = run([block('a', 'box 가'), block('b', 'box 가', 10)]);
    expect(calls).toEqual([['a']]);
    expect(results.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('호스트가 붙였다 떼는 표식은 조각의 비교에서 뺀다. 내용이 달라지면 드러난다', () => {
    const plain = '<p dir="auto"><img src="a.png" alt=""></p>';
    const marked =
      '<p dir="auto"><img src="a.png" alt="" class="loading" id="image-0" data-vscode-context="{&quot;id&quot;:1}"></p>';
    expect(fragmentSignature(marked)).toBe(fragmentSignature(plain));
    expect(fragmentSignature('<pre><code>a</code><button aria-label="Copy"><svg></svg></button></pre>')).toBe(
      fragmentSignature('<pre><code>a</code></pre>'),
    );
    expect(fragmentSignature('<p>가</p><svg><g></g></svg>')).not.toBe(fragmentSignature('<p>가</p>'));
    expect(fragmentSignature('<span style="height:2em"></span>')).toContain('height:2em');
  });

  it('설정 블록이 있으면 엔진을 부를 때마다 함께 넘긴다. 설정을 고치면 전부 다시 그린다', () => {
    const { calls, run } = setup();
    const doc = (fill: string) => [
      block('c', `config\nfill: ${fill}`),
      block('a', 'box 가', 10),
      block('b', 'box 나', 20),
    ];
    const first = run(doc('lightyellow'));
    expect(calls).toEqual([['c'], ['c', 'a'], ['c', 'b']]);
    expect(first.map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(first[1]!.svg).toContain('#fff6c9');
    calls.length = 0;
    run(doc('lightyellow'));
    expect(calls).toEqual([]);
    const changed = run(doc('navy'));
    expect(calls).toEqual([['c'], ['c', 'a'], ['c', 'b']]);
    expect(changed[2]!.svg).toContain('#1f3a5f');
  });

  it('설정이 있어도 블록 하나만 고치면 그 블록만 다시 그린다', () => {
    const { calls, run } = setup();
    run([block('c', 'config\nfill: navy'), block('a', 'box 가', 10), block('b', 'box 나', 20)]);
    calls.length = 0;
    run([block('c', 'config\nfill: navy'), block('a', 'box 가', 10), block('b', 'box 다', 20)]);
    expect(calls).toEqual([['c', 'b']]);
  });

  it('블록 안의 조각만 쓰는 블록은 독립 블록이다. 문서의 정의를 조각으로 쓰면 참조 블록이다', () => {
    expect(usesReference('define 칸\n  box $글\n\nuse 칸\n  $글 = 가')).toBe(false);
    expect(usesReference('use 칸\n  $글 = 가\ndefine 칸\n  box $글')).toBe(false);
    expect(usesReference('cols\n  use 명함\n    $이름 = 김')).toBe(true);
    expect(usesReference('define 틀\ndefine 칸\n  box 가\n\nuse 칸')).toBe(true);
  });

  it('참조 블록인지는 첫 의미 있는 줄로 가린다', () => {
    expect(usesReference('// 주석\n\ndefine 양식\nbox 가')).toBe(true);
    expect(usesReference('use 양식')).toBe(true);
    expect(usesReference('box define 아님')).toBe(false);
    expect(usesReference('useful: 1\nbox 가')).toBe(false);
  });
});

it('가이드가 그림과 슬롯, 연결선을 바꾸지 않고 정의와 사용 위치를 따로 옮긴다', () => {
  const doc = [
    block('d', 'define 카드\ncols\n  md $내용\n  box 끝', 5),
    block('u', 'rows\n  use 카드 #a\n    $내용 = 테스트\n  box #b 끝\n#a -> #b', 20),
  ];
  const plain = render({ blocks: doc, mode: 'embedded' }).blocks;
  const reuse = createReuse();
  const detailed = reuse.run(
    doc,
    (blocks) => render({ blocks, mode: 'embedded', includeLayout: true }).blocks,
  );
  expect(detailed).toMatchObject(plain);
  expect(plain[1]).not.toHaveProperty('layout');
  const moved = reuse.run(
    doc.map((b, i) => ({ ...b, id: 'new' + i, startLine: i ? 50 : 8 })),
    () => {
      throw Error('다시 그림');
    },
  );
  const cols = moved[1]!.layout![0]!.children[0]!;
  expect(cols.source).toEqual({ blockId: 'new0', line: 9 });
  expect(cols.uses).toEqual([{ blockId: 'new1', line: 51 }]);
  expect(cols.children[0]!.frame.width).toBeGreaterThan(0);
  expect(cols.flow).toBe('row');
});
