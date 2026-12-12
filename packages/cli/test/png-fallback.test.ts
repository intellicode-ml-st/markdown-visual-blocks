import { describe, expect, it, vi } from 'vitest';

// 줄 나누기가 실패하는 경우를 만든다
vi.mock('../src/png-runs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/png-runs')>()),
  splitMixedText: () => {
    throw new Error('나누기 실패');
  },
}));

const { toPng } = await import('../src/png');

describe('줄 나누기가 실패할 때', () => {
  it('나누지 않은 그림으로 PNG 를 만들고 그 사실을 알린다', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="30" font-family="system-ui, sans-serif"><text x="5" y="15">한글 é</text></svg>`;
    const result = await toPng(svg, 1);
    expect(result.png).toBeDefined();
    expect(result.png && result.note).toBe('글자 나누기에 실패해 나누지 않고 그림: 나누기 실패');
  });
});
