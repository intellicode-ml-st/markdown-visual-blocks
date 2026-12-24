import { describe, expect, it } from 'vitest';
import { diagnose } from '../src/diagnose';

const F = '```';

describe('편집기에 보일 진단', () => {
  it('문서의 줄 번호로 알린다. 전용 블록 밖은 보지 않는다', () => {
    const text = ['# 제목', '', `${F}mdv`, 'box 가', '없는종류 나', F, '', `${F}js`, '없는종류 다', F].join(
      '\n',
    );
    const found = diagnose(text);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ line: 5, ref: 'MDV1001', fatal: false });
    expect(found[0]!.message).toContain('없는종류');
  });

  it('그리지 못하게 하는 것은 오류다', () => {
    const found = diagnose([`${F}mdv`, 'box', '  """', '  닫지 않은 글자', F].join('\n'));
    expect(found.some((d) => d.fatal && d.ref === 'MDV1004')).toBe(true);
  });

  it('문서의 정의와 설정을 함께 본다', () => {
    const use = [`${F}mdv`, 'use 카드', '$이름 = 김', F].join('\n');
    expect(diagnose(use).length).toBeGreaterThan(0);
    const define = [`${F}mdv`, 'define 카드', 'box $이름', F, ''].join('\n');
    expect(diagnose(define + use)).toEqual([]);
  });

  it('문서의 블록에는 단독 파일의 제약을 알리지 않고, 단독 파일에는 알린다', () => {
    const body = 'cols\n  md\n    **굵게**\n  image ./없는파일.png';
    expect(diagnose(`${F}mdv\n${body}\n${F}`)).toEqual([]);
    const single = diagnose(body, true);
    expect(single.map((d) => d.ref)).toContain('MDV5004');
    // 파일이 있는지는 편집기가 알 수 없다
    expect(single.map((d) => d.ref)).not.toContain('MDV5005');
    // 빌드하면 그림에 들어간다. 편집기가 표를 주지 않았을 뿐이라 "미지원"이 아니다 (#74)
    expect(single.map((d) => d.ref)).not.toContain('MDV5001');
  });

  it('파일을 읽지 않아도 그림에 못 넣는 것이 분명한 이미지는 단독 파일에서 알린다 (#74)', () => {
    const text = 'cols\n  image\n  image data:image/png;base64,AAAA\n  image ./a.png';
    const refs = (single: boolean) => diagnose(text, single).map((d) => [d.line, d.ref]);
    expect(refs(true)).toEqual([
      [2, 'MDV5005'],
      [3, 'MDV5005'],
    ]);
    // 문서의 data: 이미지는 미리보기에서 보인다
    expect(refs(false)).toEqual([]);
  });

  it('이미지 표를 주면 없는 로컬 이미지도 알린다. 있는 이미지와 웹 주소는 알리지 않는다', () => {
    const body = 'cols\n  image ./있음.png\n  image ./없음.png\n  image https://example.com/a.png';
    const images = { './있음.png': { href: 'data:,', width: 10, height: 10 }, './없음.png': null };
    const document = `${F}mdv\n${body}\n${F}`;
    expect(diagnose(document, false, images)).toMatchObject([
      { line: 4, ref: 'MDV5005', fatal: false, message: expect.stringContaining('./없음.png') },
    ]);
    // 표가 없는 편집기에서는 지금처럼 알리지 않는다
    expect(diagnose(document)).toEqual([]);
    const single = diagnose(body, true, images).filter((d) => d.ref === 'MDV5005');
    expect(single.map((d) => d.line)).toEqual([3]);
  });

  it('다른 블록의 정의에 채운 이미지가 없으면, 값을 적은 줄에 그 파일의 이름으로 알린다', () => {
    const block = (...body: string[]) => [`${F}mdv`, ...body, F, ''].join('\n');
    const define = block('define 카드', 'rows', '  image $그림', '  image ./고정.png');
    const text = define + block('use 카드', '$그림 = ./없음.png') + block('use 카드', '$그림 = ./없음.png');
    const lines = (images: Record<string, null>) =>
      diagnose(text, false, images).map((d) => [d.line, d.ref, /"(.*?)"/.exec(d.message)?.[1]]);
    expect(lines({ './없음.png': null })).toEqual([
      [9, 'MDV5005', './없음.png'],
      [13, 'MDV5005', './없음.png'],
    ]);
    // 정의에 바로 적은 경로는 고칠 곳이 정의 한 곳이다. 부르는 블록마다 되풀이하지 않는다
    expect(lines({ './고정.png': null })).toEqual([[5, 'MDV5005', './고정.png']]);
  });

  it('한 블록에서 정의를 여러 번 쓰면, 없는 이미지를 저마다 값을 적은 줄에 알린다 (#74)', () => {
    const text = [
      `${F}mdv`,
      'define 카드',
      'box',
      '  image $그림',
      F,
      `${F}mdv`,
      'cols',
      '  use 카드',
      '    $그림 = ./없음1.png',
      '  use 카드',
      '    $그림 = ./없음2.png',
      F,
    ].join('\n');
    const found = diagnose(text, false, { './없음1.png': null, './없음2.png': null });
    expect(found.map((d) => [d.line, /"(.*?)"/.exec(d.message)?.[1]])).toEqual([
      [9, './없음1.png'],
      [11, './없음2.png'],
    ]);
  });

  it('블록이 없으면 아무것도 없다', () => {
    expect(diagnose('# 글만 있는 문서')).toEqual([]);
  });
});
