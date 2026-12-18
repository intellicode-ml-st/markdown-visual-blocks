import { describe, expect, it } from 'vitest';
import { describeBlock, render } from '../src/index';

describe('블록의 역할과 참조 여부는 엔진이 알려 준다', () => {
  it('역할', () => {
    expect(describeBlock('box 가').role).toBe('draw');
    expect(describeBlock('define 양식\nbox 가').role).toBe('define');
    expect(describeBlock('use 양식\n$이름 = 김').role).toBe('use');
    expect(describeBlock('config\nfill: red').role).toBe('config');
    expect(describeBlock('/help').role).toBe('help');
  });

  it('빈 줄과 주석으로 시작해도 같다', () => {
    for (const lead of ['', '\n\n', '// 주석\n', '\n// 주석\n\n']) {
      expect(describeBlock(`${lead}define 양식\nbox 가`)).toMatchObject({ role: 'define', shared: true });
      expect(describeBlock(`${lead}config\nfill: red`)).toMatchObject({ role: 'config', shared: true });
      expect(describeBlock(`${lead}use 양식`)).toMatchObject({ role: 'use', shared: false, refers: true });
    }
  });

  it('문서의 정의에 기대는가', () => {
    const refers = (source: string): boolean => describeBlock(source).refers;
    // 블록 안의 조각만 쓰면 문서의 다른 블록과 무관하다
    expect(refers('define 칸\n  box $글\n\nuse 칸\n  $글 = 가')).toBe(false);
    expect(refers('use 칸\n  $글 = 가\ndefine 칸\n  box $글')).toBe(false);
    expect(refers('cols\n  use 명함\n    $이름 = 김')).toBe(true);
    expect(refers('define 틀\ndefine 칸\n  box 가\n\nuse 칸')).toBe(true);
    expect(refers('box define 아님')).toBe(false);
    expect(refers('useful: 1\nbox 가')).toBe(false);
    expect(refers('box 가')).toBe(false);
    expect(refers('config\nfill: red')).toBe(false);
  });

  it('정의 블록은 이름도 알려 준다. 다른 블록에는 이름 칸이 없다', () => {
    expect(describeBlock('define 명함\nbox 가').name).toBe('명함');
    expect(describeBlock('// 안내\n\ndefine 명함\nhide: yes\nbox $이름').name).toBe('명함');
    for (const source of [
      'box 가',
      'config\nhide: true',
      'use 명함\n$이름 = 김',
      '/help',
      'define\nbox 가',
    ]) {
      expect(describeBlock(source), source).not.toHaveProperty('name');
    }
  });

  it('이름이 같으면 엔진이 뒤의 정의를 중복으로 본다 (이슈 #57: 화면 쪽이 이 이름으로 중복을 미리 가린다)', () => {
    const duplicated = (first: string, second: string): boolean =>
      render({
        blocks: [
          { id: 'a', source: first, startLine: 1 },
          { id: 'b', source: second, startLine: 10 },
        ],
        mode: 'embedded',
      }).blocks[1]!.warnings.some((w) => w.code === 'duplicate-define');
    const pairs: [string, string][] = [
      ['define 명함\nbox 새것', '// 안내\ndefine 명함\nhide: yes\nbox 옛것'],
      ['define 명함\nbox 가', 'define 다른것\nbox 가'],
      ['define 칸 A\nbox 가', 'define 칸 B\nbox 가'],
    ];
    for (const [first, second] of pairs) {
      const same = describeBlock(first).name === describeBlock(second).name;
      expect(duplicated(first, second), `${first} / ${second}`).toBe(same);
    }
  });

  it('표의 칸에서 문서의 정의를 써도 안다', () => {
    const source = 'table\n  | $가 | 나 |\n  $가 = use 명함';
    expect(describeBlock(source).refers).toBe(true);
    // 판정이 실제 그리기와 같은지: 정의가 있으면 그려지고 정의에 기댄다고 나온다
    const result = render({
      blocks: [
        { id: 'd', source: 'define 명함\nbox 김', startLine: 1 },
        { id: 't', source, startLine: 10 },
      ],
      mode: 'embedded',
    });
    expect(result.blocks[1]!.warnings).toEqual([]);
    expect(result.blocks[1]!.dependsOn).toContain('d');
  });
});

describe('숨긴 블록의 원문 위치', () => {
  it('선언 앞의 주석과 빈 줄을 세고 문서의 시작 줄과 무관하게 돌려준다', () => {
    const blocks = [
      { id: 'a', startLine: 27, source: '// 설명\n\nconfig\nhide: true' },
      { id: 'b', startLine: 38, source: '\n// 안내\ndefine 회의록\nhide: yes\nbox $제목' },
      { id: 'c', startLine: 52, source: 'use 회의록\n$제목 = 발표' },
      { id: 'd', startLine: 70, source: 'define 공개\nbox 공지' },
      { id: 'e', startLine: 90, source: 'define 경고\nhide: yes\nbox 공지 @wrong' },
    ];
    const output = render({ blocks, mode: 'embedded' }).blocks;
    expect(output.map((b) => b.hiddenDeclaration)).toEqual([
      { role: 'config', offset: 2 },
      { role: 'define', name: '회의록', offset: 2 },
      undefined,
      undefined,
      undefined,
    ]);
    expect(output[4]!.warnings.length).toBeGreaterThan(0);
  });
});
