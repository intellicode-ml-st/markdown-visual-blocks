import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createEstimator } from '../src/estimator';
import { render, type SourceBlock } from '../src/index';
import { markEngineVersion } from './engine-version-mark';

/**
 * Phase 1 완료 기준 1: 기준 예제 세 개의 추정 측정 결과가 기대 결과와 글자 단위로 같다 (AD-D002).
 * 기대 결과는 의도한 변경일 때만 UPDATE_GOLDEN=1 로 갱신한다.
 * 배치 규칙이나 추정 폭 표를 바꾸면 달라진다. 그때는 "빌드 결과가 달라진다"고 밝힌다 (R004).
 */
function golden(name: string, svg: string): void {
  const actual = markEngineVersion(svg);
  const path = fileURLToPath(new URL(`./golden/${name}`, import.meta.url));
  if (process.env.UPDATE_GOLDEN === '1' || !existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, actual);
  }
  expect(actual).toBe(readFileSync(path, 'utf8'));
}

const example = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

function blocksOf(markdown: string): SourceBlock[] {
  const lines = markdown.split('\n');
  const blocks: SourceBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```mdv') continue;
    const end = lines.indexOf('```', i + 1);
    blocks.push({ id: `b${i}`, source: lines.slice(i + 1, end).join('\n'), startLine: i + 2 });
    i = end;
  }
  return blocks;
}

describe('기준 예제의 기대 결과', () => {
  it('요청 처리 흐름 도식 (단독 빌드)', () => {
    const block = render({
      blocks: [{ id: 'b', source: example('flow.mdv'), startLine: 1 }],
      mode: 'standalone',
    }).blocks[0]!;
    expect(block.warnings).toEqual([]);
    golden('flow.standalone.svg', block.svg!);
  });

  it('이미지 세 장 배치 (단독 빌드. 이미지는 자리만 그린다)', () => {
    const block = render({
      blocks: [{ id: 'b', source: example('screen.mdv'), startLine: 1 }],
      mode: 'standalone',
    }).blocks[0]!;
    expect(block.warnings.map((w) => w.code)).toEqual([
      'image-standalone',
      'image-standalone',
      'image-standalone',
    ]);
    golden('screen.standalone.svg', block.svg!);
  });

  it('회의록 양식 (문서 삽입, 추정 측정기, 고정 색. 정의 하나와 사용 둘)', () => {
    const blocks = blocksOf(example('reference.md')).filter((b) => /^(define|use) 회의록/.test(b.source));
    expect(blocks).toHaveLength(3);
    const results = render({ blocks, mode: 'embedded', colors: 'fixed', measurer: createEstimator() }).blocks;
    expect(results.flatMap((r) => r.warnings)).toEqual([]);
    results.forEach((r, i) => golden(`minutes-${i}.embedded.svg`, r.svg!));
  });

  it('같은 입력을 두 번 그리면 글자 단위로 같다', () => {
    const input = {
      blocks: [{ id: 'b', source: example('flow.mdv'), startLine: 1 }],
      mode: 'standalone' as const,
    };
    expect(render(input).blocks[0]!.svg).toBe(render(input).blocks[0]!.svg);
  });
});

describe('추정 폭 표', () => {
  const width = (text: string, bold = false): number =>
    createEstimator().measureText(text, { fontSize: 100, bold }).width;

  it('글자마다 폭이 다르다. 좁은 글자는 좁게, 한글은 넓게 잡는다', () => {
    expect(width('i')).toBeLessThan(width('a'));
    expect(width('a')).toBeLessThan(width('W'));
    expect(width('W')).toBeLessThan(width('가') * 1.2);
    expect(width('가')).toBeGreaterThan(width('a') * 1.5);
    expect(width('가나')).toBeCloseTo(width('가') * 2, 6);
  });

  it('굵은 영문은 더 넓다', () => {
    expect(width('Request', true)).toBeGreaterThan(width('Request'));
  });

  it('잰 값보다 넉넉하다. 한글 한 글자는 글자 크기의 0.865배보다 크게 잡는다', () => {
    expect(width('가')).toBeGreaterThan(86.5);
    expect(width('가')).toBeLessThan(105);
  });
});
