import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { examplesOf } from './compose.mts';
import { withDefinitions } from './definitions.mts';
import { GUIDE_EXAMPLE_FILES, guideExampleSources, readExampleFiles } from './examples.mts';
import { mdvFences } from './fences.mts';
import * as guide from '../guide/examples.mts';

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

// #46: 저장소 가이드 빌드(tools/guide)는 main 에도 가므로 dev 전용인 이 폴더를 가져다 쓰지 못한다.
// artifact 는 옛 판도 읽어야 해서 자기 목록과 읽기를 둔다. 그래서 두 쪽이 같은지 여기서 대조한다
describe('저장소 가이드 빌드와 같은 예제 목록', () => {
  const FENCE = '```';
  const root = fileURLToPath(new URL('../../', import.meta.url));
  /**
   * artifact 가 플레이그라운드에 넣는 이름과 원문. 저장소 빌드는 다른 블록의 정의를 덧붙이지 않으므로, 그 덧붙이기만
   * 뺀(같은 문서의 블록을 넘기지 않은) withDefinitions 의 결과와 비교한다. 문서로 읽힐 원문을 감싸는 것은 비교에 든다
   */
  const artifactExamples = (md: string) => {
    const sources = mdvFences(md).map((f) => f.source);
    return examplesOf(md).map(({ label }, i) => ({ label, source: withDefinitions(sources[i] ?? '', []) }));
  };

  it('원고 목록이 같다', () => {
    expect(GUIDE_EXAMPLE_FILES).toEqual(guide.GUIDE_EXAMPLE_FILES);
  });

  it.each([
    ['닫는 울타리가 없는 원고', `## 가\n${FENCE}mdv\nbox a\n`],
    ['닫는 줄 뒤 빈칸', `## 가\n${FENCE}mdv\nbox a\n${FENCE} \n${FENCE}mdv\nbox b\n${FENCE}\n`],
    ['백틱 네 개 울타리', `## 글\n${FENCE}\`mdv\nmd\n  ${FENCE}mdv\n  box 가\n  ${FENCE}\n${FENCE}\`\n`],
    ['코드 예시 안의 울타리', `## 예\n${FENCE}\`markdown\n${FENCE}mdv\nbox 안\n${FENCE}\n${FENCE}\`\n`],
    ['같은 제목 아래 여러 블록', `## 가\n${FENCE}mdv\nbox 1\n${FENCE}\n${FENCE}mdv\nbox 2\n${FENCE}\n`],
  ])('%s: 두 쪽이 같은 이름과 원문을 모은다', (_, md) => {
    expect(guide.examplesOf(md)).toEqual(artifactExamples(md));
  });

  it('저장소의 원고에서도 두 쪽이 같다', () => {
    for (const text of guideExampleSources(root))
      expect(guide.examplesOf(text)).toEqual(artifactExamples(text));
  });
});
