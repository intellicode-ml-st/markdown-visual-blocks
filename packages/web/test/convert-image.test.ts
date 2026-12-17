// @vitest-environment happy-dom
import { findSlots } from '@mdv/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stageDocument } from '../src/convert';
import { releaseRoot, resultOf } from '../src/mount';

/**
 * 표 칸 안의 이미지가 늦게 읽히는 경우. 보이지 않는 결과 창에서는 읽힌 뒤의 다시 배치(화면 갱신 때)가
 * 돌지 않으므로, 변환이 기다린 뒤 스스로 다시 재야 이미지의 높이가 0이 아니다.
 * 화면 갱신 요청은 돌지 않게 막고(보이지 않는 창), 이미지는 크기를 늦게 알리고,
 * 요소의 높이는 이미지에 정해진 비가 있을 때만 폭에서 계산해 돌려준다 (happy-dom 은 배치를 하지 않는다).
 * 화면 갱신 요청이 한 번 막히면 화면 실행부의 예약이 남으므로, 이 검사는 파일을 따로 둔다.
 */
const source = 'table\n  | 그림 | $그림 |\n  $그림 = image ./late.png';

let loaded = false;

afterEach(() => {
  vi.restoreAllMocks();
  loaded = false;
  document.body.innerHTML = '';
});

function stubBrowser(): void {
  // 보이지 않는 창: 화면 갱신 요청이 돌지 않는다
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
  // 이미지는 읽히기 전에는 크기가 없다
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockImplementation(() => (loaded ? 200 : 0));
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockImplementation(() => (loaded ? 100 : 0));
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(() => loaded);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const width = parseFloat(this.style.width) || 0;
    const img = this.querySelector('img');
    // 비가 정해진 이미지만 높이를 갖는다. 정해지지 않았으면 높이 0
    const ratio = img ? parseFloat(img.style.aspectRatio) : NaN;
    const height = Number.isFinite(ratio) && ratio > 0 ? width / ratio : 0;
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
  });
}

function pageHtml(): string {
  const slots = findSlots([{ id: 'b0', source, startLine: 1 }]);
  const fragments = slots
    .map(
      (s) =>
        `<div data-mdv-slot="${s.slotId}" data-mdv-kind="image"><p><img src="data:image/png;base64,AAAA" data-late="1"></p></div>`,
    )
    .join('');
  return (
    `<div class="mdv-block" data-mdv-id="b0" data-mdv-line="1" data-mdv-source="${source.replace(/"/g, '&quot;')}">` +
    `<div class="mdv-source"><pre><code>x</code></pre></div>` +
    `<div class="mdv-fragments" hidden>${fragments}</div></div>`
  );
}

describe('표 칸 안의 늦게 읽히는 이미지', () => {
  it('변환이 기다린 뒤 다시 재므로 이미지 칸의 높이가 0이 아니다', async () => {
    stubBrowser();
    const staging = stageDocument(document, pageHtml(), true);
    // 첫 배치 뒤, 기다리는 사이에 이미지가 읽힌다
    await new Promise((resolve) => setTimeout(resolve, 100));
    loaded = true;
    document.querySelectorAll('.mdv-slot img').forEach((img) => img.dispatchEvent(new Event('load')));
    const { work } = await staging;

    const wrapper = work.querySelector<HTMLElement>('.mdv-block')!;
    const result = resultOf(wrapper)!;
    const images = result.block.slots.filter((p) => p.kind === 'image');
    expect(images.length).toBeGreaterThan(0);
    for (const placement of images) expect(placement.height).toBeGreaterThan(0);
    releaseRoot(work);
    work.remove();
  });
});
