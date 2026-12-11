/** 가이드 페이지에서 도는 스크립트. 미리보기와 같은 화면 실행부로 예제를 그린다 */
import { BLOCK_SELECTOR, mountAll, refitAll, watch } from '../../packages/web/src/index';

mountAll(document);
watch(document);
window.addEventListener('resize', () => refitAll(document));

// 예제마다 플레이그라운드로 가는 연결을 붙인다
for (const block of document.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)) {
  const link = document.createElement('a');
  link.className = 'try';
  link.textContent = '직접 고쳐 보기';
  link.href = `playground.html#src=${encodeURIComponent(block.dataset.mdvSource ?? '')}`;
  block.querySelector('.mdv-source')?.appendChild(link);
}
