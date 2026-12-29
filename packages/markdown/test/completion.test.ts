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
  expect(at('.점 #a -> #b {¦}', true)?.items.map((x) => x.label)).toEqual(['stroke', 'border', 'route']);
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

describe('오브젝트 앞의 스타일 오타', () => {
  const done = 'style done {fill:lightgreen}\n';
  it.each(['.don', '.dnoe', '.Done'])('입력한 %s만 바꿀 수 있고 진단은 없다', (word) => {
    const doc = '~~~mdv\n' + done + 'cols\n  round ' + word + '¦ 설계\n~~~';
    expect(at(doc)).toMatchObject({
      start: 8,
      end: 8 + word.length,
      query: word,
      items: [{ label: '.done', insert: '.done', example: expect.stringContaining('정의') }],
    });
    expect(diagnose(doc.replace('¦', ''))).toEqual([]);
  });

  it('뒤에 오는 설정의 한글 이름도 찾고 인용문 안의 실제 교체 범위를 준다', () => {
    const line = '>   box .기본 #이름 .페¦료2-강조 설계';
    const doc =
      '> ~~~mdv\r\n> style 기본\r\n> cols\r\n' +
      line +
      '\r\n> ~~~\r\n~~~mdv\r\n// 문서 설정\r\nconfig\r\nstyle 완료2-강조 {fill:blue}\r\n~~~';
    const start = line.indexOf('.페');
    expect(at(doc)).toMatchObject({
      start,
      end: start + '.페료2-강조'.length,
      items: [{ insert: '.완료2-강조' }],
    });
  });

  it('블록 안의 나중 정의, 이름 뒤의 여러 스타일과 조각 안에서도 제안한다', () => {
    const doc = 'define 카드\n  box #카드 .기본 .추가 .don¦ 글자\nstyle 기본\nstyle 추가\n' + done;
    expect(at(doc, true)?.items.map((i) => i.label)).toEqual(['.done']);
  });

  it.each([
    'box .done¦ 설계',
    'box .env¦ 파일',
    'box .don¦.txt',
    'box ./don¦',
    'box "글 .don¦"',
    'box ".don¦"',
    'box 앞 .don¦',
    'box .미정 .don¦',
    'box #a #b .don¦',
    'box {fill:.don¦}',
    'image .don¦',
    'md .don¦',
    'md\n  box .don¦',
    'table\n  | .don¦ |',
    'box\n  """\n  box .don¦\n  """',
    'box $x\n---\n$x=box .don¦',
    '#a -> #b : .don¦',
    'box .d¦',
    'box .don¦\nstyle dons',
    'box .don¦\nstyle don',
    'cols\n  use 카드\n    $제목 = .don¦',
    'box // .don¦',
  ])('%s에서 추측하지 않는다', (line) => {
    expect(at(done + line, true)).toBeUndefined();
  });

  it('다른 그림, 두 번째 설정, 들여쓴 글, 할당 뒤에서 이름을 가져오지 않는다', () => {
    const use = '~~~mdv\nbox .don¦\n~~~';
    for (const source of [done + 'box 예', 'config\n~~~\n~~~mdv\nconfig\n' + done, 'config\n  ' + done]) {
      expect(at('~~~mdv\n' + source + '\n~~~\n' + use)).toBeUndefined();
    }
    expect(at('box .don¦\n---\n' + done, true)).toBeUndefined();
    expect(at('box .don¦\nmd\n  ' + done, true)).toBeUndefined();
    expect(at('config\n' + done + 'box .don¦', true)).toBeUndefined();
  });

  it('알 수 없는 점 표기 뒤 따옴표는 내용이고 실제 스타일 뒤에서만 인용을 연다', () => {
    const end = 'box .env "파일 {fi¦';
    expect(at(end, true)?.items.map((i) => i.label)).toContain('fill');
    expect(at('style env\n' + end, true)).toBeUndefined();
    expect(at('~~~mdv\nconfig\nstyle env\n~~~\n~~~mdv\n' + end)).toBeUndefined();
  });
});

it('여러 줄 글자 속의 선언과 불완전한 정의는 스타일 후보를 만들지 않는다', () => {
  expect(at('text\n  """\nstyle done\n  """\nbox .don¦', true)).toBeUndefined();
  expect(at('style done {fill:red\nbox .don¦', true)).toBeUndefined();
  expect(at('style done\nbox .don¦\n' + 'style other\n'.repeat(2), true)?.items[0]?.label).toBe('.done');
});

describe('스타일 제안을 적용할 수 있는 위치', () => {
  const card = 'define 카드\n  box 가\nstyle done {fill:red}\ncols\n  ';

  it.each([
    '  box .don¦ B\nbox A',
    'text A\n  box .don¦ B',
    'image p\n  box .don¦ B',
    'rows\n  text A\n  \tbox .don¦ B',
    'text A\nwidth:200\n  use 카드 .don¦\ndefine 카드\n  box B',
    'table\n#a -> #b\n  repeat 카드 .don¦\n    | # |\n    | #c |\ndefine 카드\n  box B',
  ])('속성 줄이나 자식을 받지 않는 곳에 쓴 %s에는 스타일을 제안하지 않는다', (source) => {
    expect(at('style done {fill:red}\n' + source, true)).toBeUndefined();
  });

  it.each(['rows\n  text A\n   ', 'rows\n\ttext A\n\t ', 'box A\n  '])(
    '형제로 맞춘 줄이나 허용된 자식 줄은 스타일을 제안한다 (%s)',
    (prefix) => {
      const start = prefix.split('\n').at(-1)!.length + 'box '.length;
      expect(at('style done {fill:red}\n' + prefix + 'box .don¦ B', true)).toMatchObject({
        start,
        end: start + 4,
        items: [{ insert: '.done' }],
      });
    },
  );

  it('이름이 있는 style만 속성 줄을 열고 fi를 입력하면 양쪽 모두 fill을 제안한다', () => {
    expect(at('style\n  ¦', true)?.items.map((i) => i.label)).toContain('box');
    expect(at('style done\n  ¦', true)?.items.map((i) => i.label)).not.toContain('box');
    for (const header of ['style', 'style done']) {
      expect(at(header + '\n  fi¦', true)?.items).toMatchObject([{ insert: 'fill: ' }]);
    }
  });

  it.each(['rows', 'cols', 'use 카드', 'use 카드 #a', 'repeat 카드'])(
    '%s의 후보는 글자가 표시된다고 단정하지 않고 스타일 이름만 바꾼다',
    (head) => {
      const line = head + ' .do¦n @auto';
      const result = at(card + line, true);
      const start = 2 + head.length + 1;
      expect(result).toMatchObject({
        start,
        end: start + 4,
        items: [{ insert: '.done', example: expect.stringContaining('‘.done’ 스타일을 적용') }],
      });
      expect(result!.items[0]!.example).not.toContain('글자로 보입니다');
    },
  );

  it('조각 이름과 값, 반복 자료, 문서 사용 블록은 스타일 자리가 아니다', () => {
    for (const line of ['use .don¦', 'repeat .don¦', 'use 카드\n    $값=.don¦', 'repeat 카드\n    | .don¦ |'])
      expect(at(card + line, true)).toBeUndefined();
    expect(at('~~~mdv\nconfig\nstyle done\n~~~\n~~~mdv\nuse 카드 .don¦\n~~~')).toBeUndefined();
  });

  it.each([
    'bogus\n  """',
    'box A\n  $x = """',
    'rows\n  define 카드\n    """',
    'define\n  """',
    'define 카드\n  box X\ndefine 카드\n  """',
    'define :카드\n  box X\ndefine :카드\n  """',
    'repeat :카드\n  """',
    'text A\n  use 카드\n    $x = """',
  ])('무시한 줄 %s 뒤에서 스타일 완성을 계속한다', (bad) => {
    expect(at(bad + '\nstyle done\nbox .don¦', true)?.items).toMatchObject([{ insert: '.done' }]);
  });

  it.each(['$값 = """', '$값 =\n    """'])('조각의 여러 줄 값 %s 안의 선언은 적용하지 않는다', (open) => {
    const source = 'cols\n  use 카드\n    ' + open + '\nstyle done\n    """\nbox .don¦';
    expect(at(source, true)).toBeUndefined();
    expect(at(source + '\nstyle done', true)?.items).toMatchObject([{ insert: '.done' }]);
  });

  it('짧은 이름은 제안만 하며 점 표기를 인용하면 제안하지 않는다', () => {
    expect(at('style 완료\ntext .완성¦', true)?.items).toMatchObject([{ insert: '.완료' }]);
    expect(at('style 완료\ntext ".완성¦"', true)).toBeUndefined();
  });
});

it.each(['cols\n  use 카드\n    """', 'text\n  box\n    """'])(
  '해석에서 무시하는 %s 아래 따옴표 뒤에는 스타일을 찾는다',
  (bad) => {
    expect(at(bad + '\nstyle done\nbox .don¦', true)?.items).toMatchObject([{ insert: '.done' }]);
  },
);

it('속성 아래에 들여쓴 여러 줄 글자에서도 스타일을 가져오지 않는다', () => {
  expect(at('text\n  color:red\n    """\nstyle done\n    """\nbox .don¦', true)).toBeUndefined();
});

describe('반복 줄의 스타일은 하나씩 독립적으로 해석한다', () => {
  const start = 'define 카드\n  box 가\nstyle black {color:black}\nstyle done {fill:red}\n';
  const rows = '\n  | # |\n  | #a |';

  it('앞 스타일이 틀려도 커서가 놓인 이름만 고친다', () => {
    const source = start + 'repeat 카드 .blak .don' + rows;
    expect(at(source.replace('.blak', '.blak¦'), true)).toMatchObject({
      start: 10,
      end: 15,
      items: [{ insert: '.black' }],
    });
    const second = at(source.replace('.don', '.do¦n'), true);
    expect(second).toMatchObject({ start: 16, end: 20, query: '.do', items: [{ insert: '.done' }] });
    expect(at(source.replace('.don', '.don¦'), true)).toMatchObject({ start: 16, end: 20, query: '.don' });
  });

  it.each([
    'use 카드 .blak .don¦',
    'use "카드 .don¦ 뒤"',
    'box .blak .don¦',
    'repeat 카드 .blak .done¦',
    'repeat 카드 .blak "값 .don¦ 뒤"',
    'repeat 카드 .brand.blue "값 .don¦ 뒤"',
    'repeat 카드 .brand.blue {fill: .don¦ }',
    'repeat "카드 .don¦ 뒤"',
    'repeat 카드 .brand.blue .don¦.txt',
    'repeat 카드 .blak {fill: .don¦ }',
    'repeat 카드 .blak\n  | . |\n  | .don¦ |',
  ])('%s에는 제안하지 않는다', (line) => {
    expect(at(start + line, true)).toBeUndefined();
  });
});

it.each(['use 카드\n     $값 = """', 'box X\n     """'])(
  '한 칸만 더 들여쓴 형제의 여러 줄 글자 안에서 스타일을 가져오지 않는다 (%s)',
  (sibling) => {
    const source = 'rows\n  text A\n   ' + sibling + '\nstyle done\n     """\nbox .don¦';
    expect(at(source, true)).toBeUndefined();
  },
);

it('여러 줄 글자 안의 define은 뒤에 나오는 실제 조각의 이름을 차지하지 않는다', () => {
  const source = 'text\n  """\ndefine 카드\n  box X\n  """\ndefine 카드\n  box .don¦\nstyle done';
  expect(at(source, true)?.items).toMatchObject([{ insert: '.done' }]);
});

it('콜론으로 시작하는 조각 이름도 use 줄로 읽고 여러 줄 값 속의 스타일은 무시한다', () => {
  const source = 'define :카드\n  box $값\nuse :카드\n  $값 = """\nstyle done\n  """\nbox .don¦';
  expect(at(source, true)).toBeUndefined();
});

it.each([
  'define 카드\n  box $x\nuse 카드\nwidth: 200\n  $x = """\n  hello\n  """',
  'define 카드\n  box $x\nbox A\n  use 카드\n  color: red\n    $x = """\n    hello\n    """',
  'box #a A\nbox #b\n#a -> #b\n  """\n  hello\n"""',
  'define 카드\n  box $x\nuse 카드\ncolor: red\n  """',
])('속성이나 연결선 뒤의 여러 줄을 지나면 스타일을 제안한다 (%s)', (prefix) => {
  expect(at(prefix + '\nstyle done\nbox .don¦', true)).toMatchObject({
    start: 4,
    end: 8,
    items: [{ insert: '.done' }],
  });
});

it('속성을 사이에 둔 조각 값 안에서는 스타일을 수집하거나 제안하지 않는다', () => {
  const start = 'define 카드\n  box $x\nuse 카드\nwidth:200\n  $x = """\n';
  expect(at(start + 'style done\n  """\nbox .don¦', true)).toBeUndefined();
  expect(at(start + 'box .don¦\n  """\nstyle done', true)).toBeUndefined();
});

it.each(['.brand.blue', '.brand-blue', '.wrong.name'])('repeat에서 %s 뒤의 오타만 교체한다', (first) => {
  const start = 'define 카드\n  box 가\nstyle brand.blue {fill:blue}\nstyle done {fill:red}\n';
  const line = 'repeat 카드 ' + first + ' ';
  for (const word of ['.do¦n', '.don¦']) {
    expect(at(start + line + word + '\n  | # |\n  | #a |', true)).toMatchObject({
      start: line.length,
      end: line.length + 4,
      items: [{ insert: '.done' }],
    });
  }
});
