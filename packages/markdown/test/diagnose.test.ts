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
  });

  it('블록이 없으면 아무것도 없다', () => {
    expect(diagnose('# 글만 있는 문서')).toEqual([]);
  });
});
