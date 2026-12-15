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

  it('편집기 진단에서도 힌트와 문서 줄 번호를 유지한다', () => {
    expect(diagnose('글\n~~~mdv\nbox {align: rihgt}\n~~~')).toMatchObject([
      { line: 3, ref: 'MDV2003', message: expect.stringContaining('힌트: "right"') },
    ]);
  });
});
