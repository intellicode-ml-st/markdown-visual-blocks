import { describe, expect, it } from 'vitest';
import { render } from '../src';

const document = (...sources: string[]) =>
  render({ mode: 'embedded', blocks: sources.map((source, i) => ({ id: String(i), source, startLine: 1 })) })
    .blocks;
const draw = (source: string) => document(source)[0]!;

describe('한 줄 글자와 값', () => {
  it('인용한 기호를 그대로 두고 제목, 도형, 표 안의 이름만 채운다', () => {
    const b = draw(
      'title:"${이름}입니다"\nstyle s {fill:red}\nbox .s #id "#개발팀 {내용} @auto $이름" @auto {color:blue}\n  table\n    | .s "환영 $이름" | $그림 |\n    $그림=round "안녕 $이름"\n---\n$이름=수진',
    );
    expect(b.warnings).toEqual([]);
    for (const s of ['수진입니다', '#개발팀 {내용} @auto 수진', '환영 수진', '안녕 수진'])
      expect(b.svg).toContain(s);
  });
  it('달러 하나도 다시 해석하지 않는다', () => {
    const b = draw(String.raw`text "\$이름"
text "\"인용\" \\ \$100"
text "$이름 / $이름"
---
$이름 = $다른값`);
    expect(b.warnings).toEqual([]);
    for (const s of ['$이름', '인용', '\\ $100', '$다른값 / $다른값']) expect(b.svg).toContain(s);
  });
  it.each([
    '안녕 $name',
    '안녕 \\$name',
    '가격 $100',
    '"가격 $100"',
    '"미완 @auto {fill:red}',
    '"a" tail',
    '"\\q"',
    '"${1}"',
  ])('잘못된 글을 살리고 다음 줄을 그린다 (%s)', (value) => {
    const b = draw('text ' + value + '\ntext 계속');
    expect(b.warnings).toMatchObject([{ line: 1, severity: 'recoverable' }]);
    expect(b.svg).toContain(
      value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value.replaceAll('"', '&quot;'),
    );
    expect(b.svg).toContain('계속');
  });
  it('여러 단계에서 전달하고 빠진 값만 블록에서 채운다', () => {
    const b = draw(
      'define 말\n  box "$누구 / $기본"\ndefine 인사\n  use 말\n    $누구=$담당자\nrows\n  repeat 인사\n    | # | . | $담당자 |\n    | #a | .빨강 | 홍 |\n    | #b | | $이름 |\nstyle 빨강 {fill:red}\n#a->#b\n---\n$기본=기본값\n$이름=$글',
    );
    expect(b.warnings).toEqual([]);
    expect(b.svg).toContain('홍 / 기본값');
    expect(b.svg).toContain('$글 / 기본값');
  });
  it('문서 정의를 재사용할 때 값과 원문을 분리한다', () => {
    const [d, a, b] = document(
      'define 카드\ntitle: "담당 $이름"\nbox "안녕 $이름"',
      'use 카드\n$이름=$이름2',
      'use 카드\n$이름=김',
    );
    expect([d, a, b].flatMap((x) => x!.warnings)).toEqual([]);
    for (const [i, s] of ['$이름', '$이름2', '김'].entries())
      for (const head of ['담당', '안녕']) expect([d, a, b][i]!.svg).toContain(head + ' ' + s);
  });
  it('구분자 앞뒤의 공백과 관계없이 첫 구분자에서만 자른다', () => {
    for (const left of ['', ' '])
      for (const right of ['', ' '])
        for (const op of ['->', '--', '<->']) {
          const sep = (x: string) => left + x + right;
          const b = draw(
            'ratio' +
              sep(':') +
              '16:9\nbox #a $a {fill' +
              sep(':') +
              'red' +
              sep(',') +
              'color:blue}\nbox #b\n#a' +
              sep(op) +
              '#b' +
              sep(':') +
              '12:34\n---\n$a' +
              sep('=') +
              'https://a.b/?x=y',
          );
          expect(b.warnings).toEqual([]);
          expect(b.svg).toContain('12:34');
          expect(b.svg).toContain('https://a.b/?x=y');
        }
  });
  it('옛 문법을 무시하고 고칠 표기를 안내한다', () => {
    const b = draw('box #a\nbox #b\na -> b\n#a->b\n---\na: 1\n$b: 2\n$100=3');
    expect(b.warnings.map((w) => w.line)).toEqual([3, 4, 6, 7, 8]);
    expect(b.warnings[0]!.message).toContain('#');
    expect(b.warnings[2]!.message).toContain('=');
    expect(b.svg).not.toContain('<line');
  });
});

it('반복 열과 표 안의 잘못된 할당은 줄과 해결책을 남긴다', () => {
  const b = draw(
    'define 카드\n  box $값\nrows\n  repeat 카드\n    | 값 |\n    | 구형 |\n  repeat 카드\n    | # | . | $값 |\n    | 누락 | 빨강 | 정상 |\n  table\n    | 보임 |\n    그림: image 없음',
  );
  expect(b.warnings.map((w) => [w.code, w.line])).toEqual([
    ['repeat-header', 5],
    ['repeat-name', 9],
    ['repeat-style', 9],
    ['bad-value-line', 12],
  ]);
  expect(b.svg).toContain('정상');
  expect(b.svg).toContain('보임');
});

it('같은 조각의 확정 글자, 미지정 값, 전달한 값의 출처를 구별한다', () => {
  const b = draw(
    'define 카드\n  text "$이름, ${소속}의 $직책"\nrows\n  use 카드\n    $이름=가\n    $직책=$미정\n  use 카드\n    $이름=나\n    $직책=팀장\n---\n$소속=기획팀',
  );
  expect(b.warnings).toMatchObject([{ line: 6, code: 'missing-value' }]);
  expect(b.svg).toContain('가, 기획팀의 $미정');
  expect(b.svg).toContain('나, 기획팀의 팀장');
});

it('큰따옴표 안의 자리와 이스케이프는 본문, 경로, 여러 줄로 번지지 않는다', () => {
  const b = draw(
    'text #개발팀\ntext "$이전"\n  """\n  "안녕 $이전"\n  """\nmd 수식 $x$\nimage ./a$b.png\ntext "${_이름2}님"\n---\n$_이름2 = 한',
  );
  expect(b.warnings).toEqual([]);
  expect(b.svg).toContain('&quot;안녕 $이전&quot;');
  expect(b.svg).toContain('한님');
  expect(b.slots.map((x) => x.source)).toEqual(['수식 $x$', './a$b.png']);
});

it.each(['md 15" 모니터', 'md "앞', 'image ./15".png', 'image "경로'])(
  '인용 규칙 밖인 %s 뒤의 크기와 여백을 적용한다',
  (line) => {
    const b = draw(line + ' @200 {padding:10}');
    expect(b.warnings).toEqual([]);
    expect(b.slots).toMatchObject([{ source: line.slice(line.indexOf(' ') + 1), height: 180 }]);
  },
);

it('글 중간의 인치 기호는 경고하되 뒤에 적은 크기와 속성은 살린다', () => {
  const b = draw('cols\n  box #a 5" 모니터 @30% {fill:red}\n  box 옆');
  const correct = draw('cols\n  box #a "5\\" 모니터" @30% {fill:red}\n  box 옆');
  expect(b.warnings).toMatchObject([{ code: 'quote-text' }]);
  expect(b.svg).toBe(correct.svg);
});

it('인용한 칸의 역슬래시 쌍과 표의 줄바꿈, 세로줄을 구별한다', () => {
  const b = draw(String.raw`style s {color:red}
table
  | .s "C:\\new" | "앞\n뒤" | "가\|나" | "끝\\" |
  | "C:\\next" | 앞\n뒤 | 가\|나 | "끝\\\|뒤" |`);
  expect(b.warnings).toEqual([]);
  for (const word of ['C:\\new', 'C:\\next', '앞', '뒤', '가|나', '끝\\', '끝\\|뒤'])
    expect(b.svg).toContain('>' + word + '</text>');
});

it('반복 값에서는 큰따옴표와 역슬래시를 한 줄 글자 문법으로 풀지 않는다', () => {
  const b = draw(String.raw`define 카드
  text $값
rows
  repeat 카드
    | $값 |
    | "가\|나" |
    | 앞\n뒤 |
    | C:\\new |`);
  expect(b.warnings).toEqual([]);
  for (const word of ['&quot;가|나&quot;', '앞', '뒤', 'C:\\', 'ew'])
    expect(b.svg).toContain('>' + word + '</text>');
});

it('조사 앞에서 정의된 이름의 끝과 닫는 따옴표 뒤 공백을 안내한다', () => {
  const b = draw('box "$이름님"\nbox "가"@auto\n---\n$이름=홍');
  expect(b.warnings.find((w) => w.code === 'missing-value')?.message).toContain('${이름}님');
  expect(b.warnings.find((w) => w.code === 'quote-text')?.message).toContain('공백');
  const row = draw('table\n  | $100 | $200 | $300 |');
  expect(row.warnings.map((w) => w.message)).toEqual(
    ['$100', '$200', '$300'].map((v) => expect.stringContaining(v)),
  );
});

it('정의되지 않은 점 표기 뒤의 인치 기호가 크기와 속성을 가리지 않는다', () => {
  const result = draw('cols\n  box .env "파일 @30% {fill:red}\n  box 다음');
  expect(result.warnings.map((w) => w.ref)).toEqual(['MDV1012']);
  expect(result.svg).toContain('.env &quot;파일');
  expect(result.svg).toContain('fill="#d9534f"');
  expect(result.svg).not.toContain('@30%');
});

it('이름만 적은 줄, 기호를 인용한 줄과 스타일처럼 보이는 일반 글자를 구분한다', () => {
  const b = draw(
    'style done {fill:red}\ntext #해시태그\ntext "#해시태그"\ntext "담당 @kim"\ntext "집합 {a, b}"\ntext ".done 설계"\nround .don 설계',
  );
  expect(b.warnings).toEqual([]);
  expect(b.svg!.match(/#해시태그/g)).toHaveLength(1);
  for (const word of ['담당 @kim', '집합 {a, b}', '.done 설계', '.don 설계']) expect(b.svg).toContain(word);
  expect(b.svg).not.toContain('fill="#d9534f"');
});

it('조각의 값 이름도 조사 앞 경계로 안내하되 바깥 블록에서 채워지면 알리지 않는다', () => {
  const source = 'define 명찰\n  box "$이름님"\nuse 명찰\n  $이름=홍';
  expect(draw(source).warnings.find((w) => w.ref === 'MDV4004')?.message).toContain('${이름}님');
  const outer = draw(source + '\n---\n$이름님=별명');
  expect(outer.warnings.filter((w) => w.ref === 'MDV4004')).toEqual([]);
  expect(outer.svg).toContain('별명');
});

it('닫힌 인용 뒤에 글자가 남으면 그 위치를 알리고 긴 내용은 잘라서 알려 준다', () => {
  const long = '가'.repeat(300) + ' $name';
  const warnings = draw('box "가" 나\nbox ' + long).warnings.filter((w) => w.ref === 'MDV1012');
  expect(warnings[0]!.message).toContain('닫는 큰따옴표 뒤');
  expect(warnings[1]!.message.length).toBeLessThan(160);
  expect(warnings[1]!.message).toContain('$name');
});

it.each([
  ['bogus\n  """', 1, 'MDV1001'],
  ['box A\n  $x = """', 2, 'MDV1001'],
  ['rows\n  bogus\n    """', 2, 'MDV1001'],
  ['rows\n  define 카드\n    """', 2, 'MDV1001'],
  ['define\n  """', 1, 'MDV4003'],
  ['define 카드\n  box X\ndefine 카드\n  """', 3, 'MDV4007'],
  ['define :카드\n  box X\ndefine :카드\n  """', 3, 'MDV4007'],
  ['text A\n  use 카드\n    $x = """', 2, 'MDV1008'],
] as const)('무시한 줄의 따옴표가 이후 스타일을 가리지 않는다 (%s)', (bad, line, ref) => {
  const b = draw(bad + '\nstyle done {fill:red}\nbox .done OK');
  expect(b.warnings).toMatchObject([{ ref, line }]);
  expect(b.svg).toContain('fill="#d9534f"');
  expect(b.svg).toContain('>OK</text>');
});

it.each([
  ['😀' + '나'.repeat(23) + '$value', '$value'],
  ['$x' + '나'.repeat(61) + '😀', '$x'],
  ['😀'.repeat(30) + ' $name', '$name'],
])('MDV1012의 발췌 양 끝에서 이모지를 자르지 않는다 (%s)', (value, variable) => {
  const { warnings } = draw('box ' + value);
  expect(warnings).toMatchObject([{ ref: 'MDV1012' }]);
  const message = warnings[0]!.message;
  expect(message).not.toMatch(/[\uD800-\uDFFF\uFFFD]/u);
  expect(message).toContain(variable);
});

it('MDV1012는 큰따옴표 오류와 고치는 방법을 명세의 종결형으로 안내한다', () => {
  const { warnings } = draw('box "가" 나\nbox "가"@auto\nbox 가 $name');
  expect(warnings.map((w) => w.message)).toEqual([
    expect.stringMatching(/뒤에 글자가 남음\..*함\.$/),
    expect.stringMatching(/공백.*함\.$/),
    expect.stringMatching(/큰따옴표.*함\./),
  ]);
});

it('use 줄의 스타일 오타는 새 경고를 내지 않고 고친 이름만 조각에 적용한다', () => {
  const source = 'define 카드\n  box 가\nstyle done {fill:red}\ncols\n  use 카드 #a .don';
  const before = draw(source);
  expect(before.warnings).toEqual([]);
  expect(before.svg).toContain('>가</text>');
  expect(before.svg).not.toContain('.don');
  expect(before.svg).not.toContain('fill="#d9534f"');
  const after = draw(source + 'e');
  expect(after.warnings).toEqual([]);
  expect(after.svg).toContain('fill="#d9534f"');
});

it('앞에 모르는 스타일이 있을 때 repeat는 다음 스타일을 적용하고 use는 멈춘다', () => {
  const start = 'define 카드\n  box 가\nstyle black {color:black}\nstyle done {fill:red}\n';
  const source = start + 'repeat 카드 .blak .don\n  | # |\n  | #a |';
  const before = draw(source);
  expect(before.warnings.map((w) => w.ref)).toEqual(['MDV4011', 'MDV4011']);
  expect(before.svg).not.toContain('fill="#d9534f"');
  const after = draw(source.replace('.don', '.done'));
  expect(after.warnings.map((w) => w.ref)).toEqual(['MDV4011']);
  expect(after.svg).toContain('fill="#d9534f"');
  const use = draw(start + 'use 카드 .blak .done');
  expect(use.warnings).toEqual([]);
  expect(use.svg).not.toContain('fill="#d9534f"');
  expect(use.svg).toContain('>가</text>');
});

describe('여러 줄 글자 다음의 스타일', () => {
  const card = 'define 카드\n  box $x\n';
  const end = '\nstyle done {fill:red}\nbox .done OK';

  it.each([
    card + 'use 카드\nwidth: 200\n  $x = """\n  hello\n  """',
    card + 'box A\n  use 카드\n  color: red\n    $x = """\n    hello\n    """',
    'box #a A\nbox #b\n#a -> #b\n  """\n  hello\n"""',
    'style line {stroke:blue}\nbox #a A\nbox #b\n.line #a -> #b\n  """\n  hello\n"""',
    card + 'use 카드\nstyle other\n  fill: blue\nwidth:200\n  $x = """\n  hello\n  """',
  ])('속성과 연결선이 앞 오브젝트의 범위를 닫지 않는다 (%s)', (prefix) => {
    const b = draw(prefix + end);
    expect(b.warnings).toEqual([]);
    expect(b.svg).toContain('>hello</text>');
    expect(b.svg).toContain('>OK</text>');
    expect(b.svg).toContain('fill="#d9534f"');
  });

  it.each([
    [
      card + 'use 카드\ncolor: red\n  """',
      [
        ['MDV4004', 2],
        ['MDV2006', 5],
      ],
    ],
    [card + 'use 카드\nunknown\nwidth:200\n  $x = """\n  hello\n  """', [['MDV1001', 4]]],
    ['box A\nstyle\n  """\nhello\n"""', [['MDV2007', 2]]],
  ] as const)('잘못된 줄은 원래 경고만 남긴다 (%s)', (prefix, warnings) => {
    const b = draw(prefix + end);
    expect(b.warnings.map((w) => [w.ref, w.line])).toEqual(warnings);
    expect(b.svg).toContain('>OK</text>');
    expect(b.svg).toContain('fill="#d9534f"');
  });
});

it('repeat 줄에서 점이 든 스타일과 다음 스타일을 각각 적용한다', () => {
  const source =
    'define 카드\n  box 가\nstyle brand.blue {fill:blue}\nstyle done {fill:red}\nrepeat 카드 .brand.blue .don\n  | # |\n  | #a |';
  const b = draw(source);
  expect(b.warnings).toMatchObject([{ ref: 'MDV4011', line: 5, message: expect.stringContaining('don') }]);
  expect(b.svg).toContain('fill="#337ab7"');
  const fixed = draw(source.replace('.don', '.done'));
  expect(fixed.warnings).toEqual([]);
  expect(fixed.svg).toContain('fill="#d9534f"');
});
