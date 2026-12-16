import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readExampleFiles } from './examples.mts';

describe('판의 예제 파일 읽기', () => {
  it('번호 붙은 예제만, 열쇠는 .md 를 뺀 이름', () => {
    const files = readExampleFiles(fileURLToPath(new URL('../../examples/', import.meta.url)));
    expect(Object.keys(files)).toContain('01-flow');
    expect(Object.keys(files).every((name) => /^\d\d-/.test(name))).toBe(true);
    expect(files['01-flow']).toMatch(/^# 01\./);
  });

  it('예제 폴더가 없는 판이면 멈추지 않고 빈 묶음 (참조한 사례는 빌드가 경고하고 뺀다)', () => {
    expect(readExampleFiles(fileURLToPath(new URL('./no-such-examples/', import.meta.url)))).toEqual({});
  });
});
