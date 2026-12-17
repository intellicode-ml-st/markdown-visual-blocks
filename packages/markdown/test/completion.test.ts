import { describe, expect, it } from 'vitest';
import { completeAt, diagnose } from '../src';

function at(marked: string, single = false) {
  const before = marked.split('¦')[0]!.split('\n');
  return completeAt(marked.replace('¦', ''), before.length - 1, before.at(-1)!.length, single);
}

describe('편집 중인 문법 안내', () => {
  it('인용, 목록, 닫지 않은 울타리에서도 종류의 예제와 원문 교체 범위를 준다', () => {
    const result = at('> - ~~~mdv\r\n>     bo¦x 제목');
    expect(result).toMatchObject({ start: 6, end: 9, query: 'bo' });
    expect(result?.items).toContainEqual({
      label: 'box',
      insert: 'box',
      example: 'box #auth 인증',
      kind: 'keyword',
    });
  });

  it('단독 파일과 블록에서 현재 위치에 맞는 키와 값을 준다', () => {
    expect(at('cols\n  box 제목 {gap: 8, font-s¦}', true)?.items).toMatchObject([{ insert: 'font-size: ' }]);
    expect(at('box {fi¦ll: navy}', true)?.items).toMatchObject([{ insert: 'fill' }]);
    expect(at('~~~mdv\nbox {align:ce¦}\n~~~')?.items).toMatchObject([{ insert: ' center' }]);
    expect(at('~~~mdv\nbox\n  fill: lightb¦\n~~~')?.items).toMatchObject([{ insert: 'lightblue' }]);
    expect(at('table {hea¦}', true)?.items.map((i) => i.label)).toEqual(['head', 'head-style']);
    expect(at('box {hea¦}', true)).toBeUndefined();
    expect(at('style s {widths¦}', true)?.items).toMatchObject([{ insert: 'widths: ' }]);
    expect(at('~~~mdv\nconfig\nstyle s\n  widths¦\n~~~')?.items).toMatchObject([{ insert: 'widths: ' }]);
    expect(at('md\n  """\nbo¦', true)?.items.map((i) => i.label)).toContain('box');
    expect(at('~~~mdv\nconfig\nback¦')?.items).toMatchObject([{ insert: 'background: ' }]);
    expect(at('~~~mdv\nconfig\nbo¦')?.items.map((i) => i.label)).toEqual(['border']);
    expect(at('~~~mdv\n/¦')?.items).toMatchObject([{ insert: '/help' }]);
    expect(at('¦', true)?.items.every((i) => !!i.example && !i.example.includes('undefined'))).toBe(true);
  });

  it.each([
    'bo¦',
    '~~~js\nbo¦',
    '~~~~txt\n~~~mdv\nbo¦\n~~~\n~~~~',
    '~~~mdv\nbox\n¦~~~',
    '~~~mdv\nbox\n~~~\nbo¦',
  ])('일반 글과 다른 언어를 방해하지 않는다 (%s)', (text) => {
    expect(at(text)).toBeUndefined();
  });

  it.each([
    'md\n  bo¦',
    'table\n  bo¦',
    'box\n  """\n  bo¦',
    '// bo¦',
    'box bo¦',
    'box $x\n---\nbo¦',
    'use card\nbo¦',
    'cols\n  use card\n    bo¦',
  ])('본문과 값에 끼어들지 않는다 (%s)', (text) => {
    expect(at('~~~mdv\n' + text + '\n~~~')).toBeUndefined();
  });

  it('스타일 정의에서는 each를 제안하지 않고 묶음에서는 제안한다', () => {
    expect(at('style s {ea¦}', true)).toBeUndefined();
    expect(at('style s\n  ea¦', true)).toBeUndefined();
    expect(at('~~~mdv\nconfig\nstyle s\n  ea¦\n~~~')).toBeUndefined();
    expect(at('cols {ea¦}', true)?.items).toMatchObject([{ insert: 'each: ' }]);
  });

  it.each(['$title = """', '$title =\n    """'])('여러 줄 값(%s)이 끝나면 다시 완성한다', (opening) => {
    const start = 'cols\n  use card\n    ' + opening + '\n';
    expect(at(start + 'bo¦\n    """', true)).toBeUndefined();
    expect(at(start + '      x\n    """\n  box\n    fi¦', true)?.items).toMatchObject([{ label: 'fill' }]);
    expect(at('box 내용: """\nbo¦', true)?.items).toContainEqual(expect.objectContaining({ label: 'box' }));
  });

  it.each([
    'use card\ndefine card\n  bo¦',
    'use card\ndefine card\n  ¦',
    'use card\nbo¦\ndefine card\n// 설명\n  box',
    'define card\n  box\nuse card\nbo¦',
  ])('같은 블록의 조각은 정의 순서와 무관하게 완성한다 (%s)', (source) => {
    expect(at('~~~mdv\n' + source + '\n~~~')?.items.map((i) => i.label)).toContain('box');
  });

  it('use의 값마다 들여쓰기가 달라도 여러 줄 값이 끝나면 완성한다', () => {
    const source =
      'define card\n  box $name\n  box $title\ncols\n  use card\n    $name = test\n      $title = """\n        hello\n      """\n  bo¦';
    expect(at(source, true)?.items.map((i) => i.label)).toContain('box');
  });

  it('조각과 문서 정의를 구분해 hide를 제안한다', () => {
    expect(at('~~~mdv\ndefine card\n  box\nuse card\nhi¦\n~~~')).toBeUndefined();
    expect(at('~~~mdv\ndefine card\nhi¦\nbox\n~~~')?.items).toMatchObject([{ label: 'hide' }]);
  });

  it('긴 글자열 뒤의 구분자를 건너 현재 단어만 교체한다', () => {
    const title = 'a'.repeat(20000);
    expect(at(title + '1¦', true)).toBeUndefined();
    const prefix = 'box ' + title + ' {';
    expect(at(prefix + 'font-s¦ize}', true)).toMatchObject({
      start: prefix.length,
      end: prefix.length + 9,
      query: 'font-s',
    });
  });

  it('편집기 진단에서도 힌트와 문서 줄 번호를 유지한다', () => {
    expect(diagnose('글\n~~~mdv\nbox {align: rihgt}\n~~~')).toMatchObject([
      { line: 3, ref: 'MDV2003', message: expect.stringContaining('힌트: "right"') },
    ]);
  });
});

it('반복 조각과 자동 크기를 제안하고 자료 행은 건드리지 않는다', () => {
  expect(at('~~~mdv\nrows\n  rep¦')?.items).toMatchObject([{ insert: 'repeat' }]);
  expect(at('~~~mdv\nrows\n  repeat 카드 @au¦')?.items).toMatchObject([{ insert: 'auto' }]);
  expect(at('box {size: a¦}', true)?.items).toMatchObject([{ insert: 'auto' }]);
  expect(at('~~~mdv\nrepeat 카드\n  bo¦')).toBeUndefined();
});

it('큰따옴표 안에서 제안을 멈추고 닫으면 기존 제안을 재개한다', () => {
  expect(at('box "글 \\" {fi¦"', true)).toBeUndefined();
  expect(at('box "@start @a¦"', true)).toBeUndefined();
  expect(at('box "{내용}" @a¦', true)?.items).toMatchObject([{ label: 'auto' }]);
  expect(at('box "{내용}" {fi¦}', true)?.items).toMatchObject([{ label: 'fill' }]);
});

it('연결선과 라벨에서 해당 위치의 속성만 제안한다', () => {
  expect(at('.점 #a -> #b {¦}', true)?.items.map((x) => x.label)).toEqual(['stroke', 'border']);
  expect(at('#a->#b {stroke:red} : .글 "{기호}" {¦}', true)?.items.map((x) => x.label)).toEqual([
    'color',
    'font-size',
    'font-weight',
  ]);
  expect(at('#a->#b : "문장 {fo¦"', true)).toBeUndefined();
});

it.each(['md 15" 모니터', 'md "앞', 'image ./15".png', 'box 5" 모니터'])(
  '%s 뒤에서 크기와 속성을 제안한다',
  (line) => {
    expect(at(line + ' @a¦', true)?.items).toMatchObject([{ label: 'auto' }]);
    expect(at(line + ' {padd¦}', true)?.items).toMatchObject([{ label: 'padding' }]);
  },
);

it('연결선과 라벨에서 각 속성의 값만 제안한다', () => {
  expect(at('#a->#b {border:¦}', true)?.items.map((x) => x.label)).toEqual([
    'solid',
    'dashed',
    'dotted',
    'none',
  ]);
  expect(at('#a->#b : 값 {font-weight:¦}', true)?.items.map((x) => x.label)).toEqual(['normal', 'bold']);
});
