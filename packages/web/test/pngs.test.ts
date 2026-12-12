import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/png', () => ({
  svgToPngBase64: vi.fn(async (svg: string) => {
    if (svg.includes('나쁨')) throw new Error('그림을 읽지 못함');
    return 'UE5H';
  }),
}));

const { addPngs } = await import('../src/convert');

const figure = (line: number, svg?: string) => ({
  line,
  status: svg ? ('drawn' as const) : ('source' as const),
  ...(svg ? { svg } : {}),
  width: 10,
  height: 10,
  warnings: [],
});

describe('블록마다 PNG 만들기', () => {
  it('한 블록이 실패해도 멈추지 않고, 그 블록은 PNG 없이 두고 경고 줄을 더한다', async () => {
    const { figures, lines } = await addPngs([
      figure(3, '<svg>좋음</svg>'),
      figure(9),
      figure(14, '<svg>나쁨</svg>'),
      figure(20, '<svg>좋음</svg>'),
    ]);
    expect(figures.map((f) => [f.line, f.pngBase64])).toEqual([
      [3, 'UE5H'],
      [9, undefined],
      [14, undefined],
      [20, 'UE5H'],
    ]);
    expect(figures[2]!.svg).toBe('<svg>나쁨</svg>');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/줄 14.*PNG.*SVG만 저장함.*그림을 읽지 못함/);
  });
});
