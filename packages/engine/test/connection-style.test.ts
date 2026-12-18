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

describe('라벨의 높이와 연결 줄 진단', () => {
  const diagram = (source: string) =>
    render({
      mode: 'embedded',
      includeLayout: true,
      blocks: [{ source, id: 'a', startLine: 1 }],
    }).blocks[0]!;
  const position = (svg: string, text: string) =>
    Number(new RegExp('<text [^>]*y="([^"]+)"[^>]*>' + text + '</text>').exec(svg)![1]);

  it.each([48, 64])('크기 %i인 라벨의 줄 전체를 자동 높이에 포함한다', (size) => {
    const source = 'cols {gap:150}\n  box #a 요청\n  box #b 응답\n#a->#b: OK {font-size:' + size + '}';
    const result = render({ mode: 'standalone', blocks: [{ source, id: 'a', startLine: 1 }] }).blocks[0]!;
    expect(result.warnings).toEqual([]);
    const y = position(result.svg!, 'OK');
    expect(y).toBeGreaterThanOrEqual(size * 0.7 - 0.001);
    expect(y + size * 0.7).toBeLessThanOrEqual(result.height + 0.001);
    expect(position(result.svg!, '요청') - y).toBeGreaterThan(size * 0.7);
    expect(diagram('ratio:16:9\n' + source).height).toBe(450);
  });

  it('제목 아래의 라벨 공간만큼 도형, 선, 가이드와 Markdown 자리를 함께 내린다', () => {
    const start = 'title:제목\n' + pair + 'md 다음\n#a->#b: OK';
    const small = diagram(start);
    const big = diagram(start + ' {font-size:80}');
    const delta = big.height - small.height;
    expect(delta).toBeGreaterThan(0);
    expect(position(big.svg!, 'OK') - 56).toBeGreaterThan(position(big.svg!, '제목'));
    expect(big.slots[0]!.y - small.slots[0]!.y).toBeCloseTo(delta);
    expect(big.layout![0]!.children[0]!.box.y - small.layout![0]!.children[0]!.box.y).toBeCloseTo(delta);
    const lineY = (svg: string) => Number(/<line [^>]*y1="([^"]+)"/.exec(svg)![1]);
    expect(lineY(big.svg!) - lineY(small.svg!)).toBeCloseTo(delta);
  });

  it('음수와 선택 값 오타는 도형과 같은 경고와 힌트를 남긴다', () => {
    const b = draw('style 작게 {font-size:-20}\n#a -> #b {border:dased} : .작게 값 {font-weight:bld}');
    expect(b.warnings.map((w) => [w.ref, w.line])).toEqual([
      ['MDV3001', 4],
      ['MDV2003', 5],
      ['MDV2003', 5],
    ]);
    expect(b.warnings[1]!.message).toContain('dashed');
    expect(b.warnings[2]!.message).toContain('bold');
    expect(draw('#a -> #b : 값 {font-size:-20}').warnings).toMatchObject([{ ref: 'MDV3001', line: 4 }]);
    expect(b.svg).toContain('font-size="1"');
  });

  it.each([' ', ':'])('반대 위치의 키는 올바른 자리를 알려 준다 (%s)', (sep) => {
    const b = draw('#a -> #b {color' + sep + 'red} : 값 {stroke' + sep + 'red}');
    expect(b.warnings).toHaveLength(2);
    expect(b.warnings[0]!.message).toContain('라벨');
    expect(b.warnings[1]!.message).toContain('도착점');
    const good = draw('#a->#b {stroke red} : 글 {color red}');
    expect(good.warnings[0]!.message).toContain('stroke: red');
    expect(good.warnings[1]!.message).toContain('color: red');
  });

  it.each([
    ['#a->#b{stroke:red} : 값', '공백'],
    ['#a -> #b {stroke:red : 값', '}'],
    ['#a -> #b {stroke:red} 값', '콜론'],
  ])('연결 줄에 빠진 기호나 공백을 알려 준다 (%s)', (input, clue) => {
    const b = draw(input);
    expect(b.warnings).toMatchObject([{ line: 4, message: expect.stringContaining(clue) }]);
  });

  it('점으로 시작하는 라벨과 숨긴 선, 맞닿은 도형을 구별한다', () => {
    expect(draw('#a->#b: .env').warnings).toMatchObject([{ ref: 'MDV4011' }]);
    const b = draw('#a->#b {stroke:none}: ".env 파일" {color:none}');
    expect(b.warnings).toEqual([]);
    expect(b.svg).not.toMatch(/<line |<polygon/);
    expect(b.svg).toContain('fill="#222222">.env 파일');
    for (const border of ['solid', 'none']) {
      const s = pair + '#a->#b {border:' + border + '}: 완료';
      expect(diagram(s.replace('120', '0')).svg).not.toContain('완료');
      expect(diagram(s.replace('120', '1')).svg).toContain('완료');
    }
  });
});
it('라벨 뒤의 변수 경계도 도형과 같이 안내한다', () => {
  const b = draw('#a -> #b : "담당 $이름님"\n---\n$이름 = 홍');
  expect(b.warnings.find((w) => w.code === 'missing-value')?.message).toContain('${이름}님');
});
it('맞닿은 상자 사이의 라벨은 상자 글자와 상관없이 생략한다', () => {
  // 끝점 거리가 계산 오차로 0이 아닌 아주 작은 값이 되어도 길이 0으로 본다 (PR #48 리뷰)
  const touching = (a: string, b: string) =>
    renderAll(`cols {gap:0}\n  box #a ${a}\n  box #b ${b}\n#a -> #b {border:none} : OK {font-size:64}`)[0]!;
  for (const [a, b] of [
    ['a', 'b'],
    ['요청', '응답'],
  ]) {
    const block = touching(a!, b!);
    expect(block.svg, `${a}/${b}`).not.toContain('>OK<');
  }
  const height = (s: string) => /<svg[^>]*\sheight="([\d.]+)"/.exec(s)?.[1];
  expect(height(touching('a', 'b').svg!)).toBe(height(touching('요청', '응답').svg!));
});
it('콜론만 빠진 연결 줄은 이미 쓴 #이름 대신 라벨 앞의 콜론을 안내한다', () => {
  // PR #48 리뷰: 선 속성이 없으면 "연결 양쪽에 #이름을 쓰세요"가 나왔다
  const message = (line: string) => {
    const found = draw(line).warnings.filter((w) => w.code === 'bad-connection');
    expect(found, line).toHaveLength(1);
    return found[0]!.message;
  };
  for (const line of ['#a -> #b 값', '#a -> #b 값 {color:red}', '#a<->#b 승인 대기']) {
    expect(message(line), line).toContain('라벨 앞에 콜론(:)');
    expect(message(line), line).not.toContain('#이름을 쓰세요');
  }
  // 선 뒤에 스타일을 쓴 줄과 선 속성 뒤 라벨은 지금 안내를 지킨다
  expect(message('#a -> #b .선 : 실패')).toContain('선 스타일은 출발점 앞에');
  expect(message('#a -> #b {color:red} 값')).toContain('선 속성 뒤에 라벨을 쓸 때는 콜론');
  // PR #59 다시 리뷰: 점만으로 된 낱말(..., ..)은 스타일로 읽히지 않는 라벨 글자다. 선 속성 뒤에서도 콜론을 안내한다
  for (const tail of ['... 대기 중', '...', '..', '....']) {
    expect(message(`#a -> #b ${tail}`), tail).toContain('라벨 앞에 콜론(:)');
    expect(message(`#a -> #b {stroke:red} ${tail}`), `{stroke:red} ${tail}`).toContain(
      '선 속성 뒤에 라벨을 쓸 때는 콜론',
    );
    // 안내대로 콜론을 넣으면 그 글자 그대로 그려진다
    const fixed = draw(`#a -> #b {stroke:red} : ${tail}`);
    expect(fixed.warnings, tail).toEqual([]);
    expect(fixed.svg, tail).toContain(`>${tail}</text>`);
  }
  // PR #55 리뷰: 도착점 뒤가 화살표나 #이름이면 라벨이 아니다. 안내대로 콜론을 넣으면 "-> #c"가 라벨로 그려진다
  for (const line of ['#a -> #b -> #c', '#a -> #b #c', '#a->#b--#c']) {
    expect(message(line), line).toContain('#이름을 쓰세요');
    expect(message(line), line).not.toContain('라벨 앞에 콜론');
  }
  // 도착점 뒤의 스타일 다음에 글자가 오면 라벨 스타일이다. 콜론은 스타일 앞에 넣는다
  const styled = (line: string) => message('style 강조 {color:red}\nstyle 굵게 {font-weight:bold}\n' + line);
  for (const line of ['#a -> #b .강조 실패', '#a -> #b .강조 .굵게 실패']) {
    expect(styled(line), line).toContain('라벨 앞에 콜론(:)');
    // PR #58 리뷰: 글자 앞에만 콜론을 넣으면 스타일이 선 스타일이 되어 글자색이 버려진다
    expect(styled(line), line).toContain('라벨의 스타일은 콜론 뒤에');
  }
  expect(message('#a -> #b 값')).not.toContain('라벨의 스타일');
  // PR #58 리뷰: 스타일 이름에 콜론을 붙여 쓴 줄(.선:)은 라벨 스타일이 아니다. 띄어 쓴 줄과 같이 안내한다
  for (const line of ['#a -> #b .선: 실패', '#a -> #b .강조: 실패', '#a -> #b .선 : 실패']) {
    const found = message('style 선 {stroke:red}\nstyle 강조 {color:red}\n' + line);
    expect(found, line).toContain('선 스타일은 출발점 앞에');
    expect(found, line).not.toContain('라벨 앞에 콜론');
  }
  // PR #58 리뷰: 선 속성 뒤가 화살표나 #이름이어도 라벨이 아니다. 안내대로 콜론을 넣으면 "-> #c"가 라벨로 그려진다
  for (const line of [
    '#a -> #b {stroke:red} -> #c',
    '#a -> #b {stroke:red} #c',
    '#a -> #b {stroke:red} --#c',
  ]) {
    expect(message(line), line).toContain('#이름을 쓰세요');
    expect(message(line), line).not.toContain('콜론');
  }
});
it('도착점 뒤의 스타일은 선 속성이 있든 없든 같은 안내를 받고, 라벨 스타일 안내는 선 스타일의 자리도 알린다', () => {
  const message = (line: string) => {
    const source = 'style 선 {stroke:red}\nstyle 강조 {color:red}\nstyle 강조:특수 {color:red}\n' + line;
    const found = draw(source).warnings.filter((w) => w.code === 'bad-connection');
    expect(found, line).toHaveLength(1);
    return found[0]!.message;
  };
  // PR #58 리뷰 1: 해석 단계는 .선이 선 스타일인지 모른다(정의가 뒤나 다른 블록에 올 수 있다).
  // 라벨 자리로만 보내면 선 속성이 경고 없이 빠지므로 두 자리를 함께 알린다
  const labelStyle =
    '라벨 앞에 콜론(:)을 넣으세요. 라벨의 스타일은 콜론 뒤에, 선 스타일은 출발점 앞에 둡니다.';
  // PR #59 리뷰 4: 스타일 다음이 콜론이면 그 스타일이 어느 자리의 것인지 모른다. 출발점 앞으로만 보내면 라벨 스타일이 경고 없이 빠진다
  const styleColon =
    '스타일은 도착점과 콜론 사이에 둘 수 없습니다. 선 스타일은 출발점 앞에, 라벨의 스타일은 콜론 뒤에 둡니다.';
  const basic = '연결 양쪽에 #이름을 쓰세요.';
  for (const [tail, expected] of [
    ['.선 실패', labelStyle],
    ['.강조 실패', labelStyle],
    // PR #58 리뷰 2: 이름 가운데의 콜론은 이름의 일부다(STYLE_USE와 같다). 끝에 붙은 콜론은 라벨 구분으로 본다
    ['.강조:특수 실패', labelStyle],
    // PR #59 리뷰 3: 콜론이 이어지거나 콜론으로 시작하는 이름도 STYLE_USE처럼 받는다. 이름 끝 글자만 콜론이 아니다
    ['.강조::특수 실패', labelStyle],
    ['.:특수 실패', labelStyle],
    ['.강조:실패', basic],
    // PR #58 리뷰 3: 스타일 다음이 화살표, #이름, 콜론, 줄 끝이면 라벨이 아니다
    ['.강조 -> #c', basic],
    ['.강조 #c', basic],
    ['.강조', basic],
    ['.선: 실패', styleColon],
    ['.강조 : 실패', styleColon],
    ['.강조 :실패', styleColon],
    ['.강조 .선 : 실패', styleColon],
    ['.강조:', styleColon],
    // PR #59 리뷰 2: 스타일로 읽지 못한 점은 라벨 글자가 아니다. 안내대로 콜론을 넣으면 "-> #c"가 라벨이 되어 c로 가는 선이 사라진다
    ['.강조->#c', basic],
    ['.:특수 -> #c', basic],
    ['.a.b 실패', basic],
    ['. 실패', basic],
    // PR #59 다시 리뷰: 스타일 다음의 점만으로 된 낱말도 라벨 글자다
    ['.강조 ...', labelStyle],
    ['.강조 ... 대기', labelStyle],
    // 점 뒤에 글자가 붙으면 점을 더 친 스타일 오타(..강조)와 가릴 수 없어 라벨 글자로 보지 않는다
    ['..강조 실패', basic],
    ['...대기 중', basic],
  ] as const) {
    const plain = message(`#a -> #b ${tail}`);
    expect(plain, tail).toContain(expected);
    // 선 속성 뒤에서는 닫는 } 바로 뒤의 글자만 보고 콜론을 권했다. 안내대로 고치면 "-> #c"가 라벨이 된다
    expect(message(`#a -> #b {stroke:red} ${tail}`), `{stroke:red} ${tail}`).toBe(plain);
  }
  // 어느 안내도 딱 맞지 않는 꼬리도 선 속성 유무와 상관없이 같은 안내를 받는다
  for (const tail of ['.강조:: 실패', '.강조::', '.: 실패', '.:', '.강조 ::실패', '.강조: .선 실패']) {
    expect(message(`#a -> #b {stroke:red} ${tail}`), `{stroke:red} ${tail}`).toBe(
      message(`#a -> #b ${tail}`),
    );
  }
});
it('선 속성 뒤의 { 는 라벨 속성의 자리라서 콜론을 안내한다', () => {
  // PR #59 리뷰 2: 선 속성이 없는 줄에서 도착점 뒤의 { 는 선 속성이다. 선 속성을 이미 썼으면 뒤의 { 는 라벨 속성뿐이고,
  // 라벨 속성의 자리는 콜론 뒤다(선 속성에 라벨 속성을 쓰면 나오는 힌트와 같다). "#이름을 쓰세요"는 이미 맞는 양 끝을 고치라고 한다
  const message = (line: string) =>
    draw('style 강조 {color:red}\n' + line).warnings.find((w) => w.code === 'bad-connection')!.message;
  expect(message('#a -> #b {stroke:red} {color:blue}')).toContain('선 속성 뒤에 라벨을 쓸 때는 콜론');
  expect(message('#a -> #b {stroke:red} .강조 {color:red}')).toContain('라벨 앞에 콜론(:)을 넣으세요.');
});
it('선 속성 뒤 글자에 줄 끝 문자(CR, U+2028, U+2029)가 있어도 그 연결 줄만 건너뛴다', () => {
  // PR #59 리뷰 1: 줄은 LF와 CRLF로만 나눈다. 줄 안에 남은 줄 끝 문자를 (.*)$가 넘지 못해 블록 전체가 내부 오류로 실패했다
  for (const line of [
    '#a -> #b {stroke:red} 실패\u2028사유',
    '#a -> #b {stroke:red} .강조 실패\u2029사유',
    '#a -> #b {stroke:red} 실패\r사유',
  ]) {
    const b = draw(`${line}\nbox 끝`);
    const name = JSON.stringify(line);
    expect(b.status, name).toBe('drawn');
    expect(
      b.warnings.map((w) => `${w.code}@${w.line}`),
      name,
    ).toEqual(['bad-connection@4']);
    expect(b.svg, name).toContain('>끝</text>');
  }
});
it('맞닿은 상자 사이의 선과 화살촉은 상자 글자와 상관없이 그리지 않는다', () => {
  // PR #55 리뷰: 라벨만 길이 기준(MIN_LENGTH)으로 빼고, 선은 길이가 정확히 0일 때만 뺐다
  for (const [a, b] of [
    ['a', 'b'],
    ['요청', '응답'],
  ]) {
    for (const kind of ['->', '<->', '--']) {
      const svg = renderAll(`cols {gap:0}\n  box #a ${a}\n  box #b ${b}\n#a ${kind} #b : OK`)[0]!.svg!;
      expect(svg, `${a}/${b} ${kind}`).not.toMatch(/<line |<polygon/);
    }
  }
});
