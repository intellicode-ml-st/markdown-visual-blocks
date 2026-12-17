import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { examplesOf } from './compose.mts';
import { guideExampleSources, readExampleFiles } from './examples.mts';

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

describe('플레이그라운드 예제 목록의 원고', () => {
  it('문법 가이드, 그리고 판에 있으면 반복 작성 예제(examples/11-authoring.md). 가이드 빌드와 같은 차례', () => {
    const root = mkdtempSync(join(tmpdir(), 'mdv-guide-examples-'));
    try {
      mkdirSync(join(root, 'docs', 'guide'), { recursive: true });
      writeFileSync(join(root, 'docs', 'guide', 'syntax.md'), '문법');
      expect(guideExampleSources(root)).toEqual(['문법']);
      mkdirSync(join(root, 'examples'));
      writeFileSync(join(root, 'examples', '11-authoring.md'), '반복');
      expect(guideExampleSources(root)).toEqual(['문법', '반복']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('문법 가이드가 예제 목록에서 고르라고 한 이름은 모두 목록에 있다 (저장소의 원고로)', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const labels = guideExampleSources(root)
      .flatMap((text) => examplesOf(text))
      .map((example) => example.label);
    const syntax = readFileSync(join(root, 'docs', 'guide', 'syntax.md'), 'utf8');
    const asked = syntax
      .split('\n')
      .filter((line) => line.includes('예제 목록에서'))
      .flatMap((line) => [...line.slice(line.indexOf('예제 목록에서')).matchAll(/\*\*([^*]+)\*\*/g)])
      .map((match) => match[1] ?? '');
    expect(asked.length).toBeGreaterThan(0);
    for (const name of asked)
      expect(
        labels.some((label) => label.startsWith(name)),
        name,
      ).toBe(true);
  });
});
