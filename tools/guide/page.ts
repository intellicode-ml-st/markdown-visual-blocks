/** 가이드 페이지에서 도는 스크립트. 미리보기와 같은 화면 실행부로 예제를 그린다 */
import { BLOCK_SELECTOR, mountAll, refitAll, watch } from '../../packages/web/src/index';

mountAll(document);
watch(document);
window.addEventListener('resize', () => refitAll(document));

/**
 * 빌드가 넣은 열 원문 표(examples.mts 의 openedSources). 다른 블록의 정의를 쓰는 블록은 정의 블록과 함께,
 * md 본문에 울타리를 적은 블록은 긴 울타리로 감싸 연다. 열쇠는 블록 원문(끝 줄바꿈 없이)
 */
const opened = JSON.parse(document.getElementById('mdv-opened')?.textContent ?? '{}') as Record<
  string,
  string
>;

// 예제마다 플레이그라운드로 가는 연결을 붙인다. 예제 목록과 같은 원문을 연다
for (const block of document.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)) {
  const source = block.dataset.mdvSource ?? '';
  const link = document.createElement('a');
  link.className = 'try';
  link.textContent = '직접 고쳐 보기';
  link.href = `playground.html#src=${encodeURIComponent(opened[source.replace(/\n$/, '')] ?? source)}`;
  block.querySelector('.mdv-source')?.appendChild(link);
}
