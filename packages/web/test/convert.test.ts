// @vitest-environment happy-dom
import { findSlots, render } from '@mdv/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { composeSvg } from '../src/capture';
import { captureDocument, convertDocument, withStagedDocument } from '../src/convert';
import { configure, mountAll, resultOf } from '../src/mount';

const esc = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** 미리보기 연결부가 만드는 블록 자리와 같은 HTML */
function blockHtml(id: string, line: number, source: string): string {
  const fragments = findSlots([{ id, source, startLine: line }])
    .map((s) => `<div data-mdv-slot="${s.slotId}" data-mdv-kind="${s.kind}"><p>${esc(s.source)}</p></div>`)
    .join('');
  return (
    `<div class="mdv-block" data-mdv-id="${id}" data-mdv-line="${line}" data-mdv-source="${esc(source)}">` +
    `<div class="mdv-source"><pre><code>${esc(source)}</code></pre></div>` +
    `<div class="mdv-fragments" hidden>${fragments}</div></div>`
  );
}

const svgOf = (wrapper: Element): string => wrapper.querySelector('.mdv-host')?.shadowRoot?.innerHTML ?? '';

beforeEach(() => {
  document.body.innerHTML = '';
  configure({});
});

describe('문서 변환은 화면 실행부의 전체 설정을 바꾸지 않는다', () => {
  const page = `<h1>제목</h1>${blockHtml('b2', 3, 'box 가')}<p>글</p>`;

  it('저장할 블록을 읽다가 실패해도 임시 영역과 배치 결과를 정리한다', async () => {
    let wrapper!: HTMLElement;
    await expect(
      withStagedDocument(document, page, true, (work) => {
        wrapper = work.querySelector<HTMLElement>('.mdv-block')!;
        expect(resultOf(wrapper)).toBeDefined();
        throw new Error('저장 중단');
      }),
    ).rejects.toThrow('저장 중단');
    expect(wrapper.isConnected).toBe(false);
    expect(resultOf(wrapper)).toBeUndefined();
  });

  it('변환하는 동안 다시 그려진 미리보기는 호스트의 색으로 그려진다', async () => {
    document.body.innerHTML = blockHtml('b2', 3, 'box 가');
    const preview = document.body.firstElementChild as HTMLElement;
    mountAll(document);
    expect(svgOf(preview)).toContain('currentColor');

    const converting = convertDocument(document, page);
    // 변환이 기다리는 사이에 미리보기의 내용이 바뀌어 다시 그려진다
    preview.dataset.mdvSource = 'box 나';
    mountAll(document);
    expect(svgOf(preview)).toContain('currentColor');
    expect(svgOf(preview)).not.toContain('#222222');

    const { html } = await converting;
    // 변환본은 고정한 색이다
    expect(html).toContain('mdv-figure');
    expect(html).toContain('#222222');
    expect(html).not.toContain('currentColor');
    // 미리보기는 그대로다
    expect(svgOf(preview)).toContain('currentColor');
  });

  it('두 변환이 겹쳐도, 끝난 뒤의 미리보기는 호스트의 색이다', async () => {
    const [first, second] = await Promise.all([
      convertDocument(document, page),
      convertDocument(document, page),
    ]);
    expect(first.html).toContain('#222222');
    expect(second.html).toBe(first.html);

    document.body.innerHTML = blockHtml('b2', 3, 'box 다');
    mountAll(document);
    expect(svgOf(document.body.firstElementChild!)).toContain('currentColor');
  });

  it('문서 전체를 그리는 실행은 재는 자리의 복사본을 건드리지 않는다', async () => {
    document.body.innerHTML = blockHtml('b2', 3, 'box 가');
    mountAll(document);
    const converting = convertDocument(document, page);
    const copies = Array.from(document.querySelectorAll<HTMLElement>('.mdv-block')).slice(1);
    expect(copies).toHaveLength(1);
    const before = resultOf(copies[0]!);
    // 문서 전체를 억지로 다시 그려도 복사본의 결과는 그대로다
    mountAll(document, new Set(Array.from(document.querySelectorAll<HTMLElement>('.mdv-block'))));
    expect(resultOf(copies[0]!)).toBe(before);
    expect(svgOf(copies[0]!)).not.toContain('currentColor');
    await converting;
  });
});

describe('그림에 칸의 내용을 넣기', () => {
  it('칸 내용의 $ 표기가 그대로 남는다', () => {
    const source = 'md\n  값';
    const block = render({ blocks: [{ id: 'b', source, startLine: 1 }], mode: 'embedded' }).blocks[0]!;
    expect(block.slots).toHaveLength(1);
    const texts = ['$$x^2$$', "가 $& 나 $' 다 $` 라", '$1 $<name>'];
    for (const text of texts) {
      const slot = document.createElement('div');
      const body = document.createElement('div');
      body.textContent = text;
      slot.appendChild(body);
      const svg = composeSvg(block, new Map([[block.slots[0]!.slotId, slot]]));
      expect(svg, text).toContain(
        `>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`,
      );
      expect(svg.match(/<\/svg>/g), text).toHaveLength(1);
      expect(svg.endsWith('</svg>')).toBe(true);
    }
  });
});

describe('블록마다 그림 만들기 (GitHub용 변환)', () => {
  it('그려진 블록만 그림이 있고, 줄 번호로 원문의 블록과 짝을 짓는다', async () => {
    const page =
      `<h1>제목</h1>` +
      blockHtml('b2', 3, 'define 카드\nhide: yes\nbox $이름') +
      blockHtml('b8', 9, 'use 카드\n$이름 = 김') +
      `<p>글</p>` +
      blockHtml('b13', 14, 'config\nfill: lightyellow') +
      blockHtml('b17', 18, 'box 가\n없는종류 나');
    const { figures } = await captureDocument(document, page);
    expect(figures.map((f) => [f.line, f.status, Boolean(f.svg)])).toEqual([
      [3, 'hidden', false],
      [9, 'drawn', true],
      [14, 'source', false],
      [18, 'drawn', true],
    ]);
    expect(figures[1]!.svg).toMatch(/^<svg[\s\S]*김[\s\S]*<\/svg>$/);
    expect(figures[3]!.warnings.length).toBeGreaterThan(0);
    // 재는 자리는 치운다
    expect(document.body.querySelectorAll('.mdv-block')).toHaveLength(0);
  });
});

it('가이드를 켠 상태에서도 저장용 SVG와 변환본에 가이드가 들어가지 않는다', async () => {
  const page = blockHtml('b', 1, 'cols\n  text 시작 @auto\n  md 내용');
  document.body.innerHTML = page;
  mountAll(document);
  const preview = document.querySelector<HTMLElement>('.mdv-block')!;
  const { block, slots } = resultOf(preview)!;
  const before = composeSvg(block, slots);
  const guides = preview.querySelector('.mdv-guides')!.shadowRoot!;
  guides.querySelector('button')!.click();
  expect(guides.querySelector('svg')).toBeTruthy();
  expect(composeSvg(block, slots)).toBe(before);
  const { html } = await convertDocument(document, page);
  expect(html).not.toContain('mdv-guides');
  expect(html).not.toContain('가이드');
  expect(html).toContain('시작');
});

it('같은 문서를 거듭 저장하거나 미리보기를 함께 열어도 칸 제목과 링크가 같은 HTML과 SVG를 만든다', async () => {
  const page = blockHtml('b2', 3, 'md 제목').replace(
    '<p>제목</p>',
    '<h2 id="t">제목</h2><a href="#t">이동</a>',
  );
  const first = await convertDocument(document, page);
  const svg = (await captureDocument(document, page)).figures[0]!.svg!;
  expect(svg).toContain('mdv-heading-');
  document.body.innerHTML = page;
  mountAll(document);
  const [second, third, saved] = await Promise.all([
    convertDocument(document, page),
    convertDocument(document, page),
    captureDocument(document, page),
  ]);
  expect(saved.figures[0]!.svg).toBe(svg);
  expect(second.html).toBe(first.html);
  expect(third.html).toBe(first.html);
  const id = first.html.match(/<h2 id="([^"]+)"/)![1]!;
  const collision = await convertDocument(document, '<h1 id="' + id + '">본문</h1>' + page);
  const next = collision.html.match(/<h2 id="([^"]+)"/)![1]!;
  expect(next).not.toBe(id);
  expect(collision.html).toContain('href="#' + next + '"');
});
