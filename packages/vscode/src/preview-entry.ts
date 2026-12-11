/**
 * 미리보기 화면에 실리는 스크립트. 내용이 바뀔 때마다 다시 실행된다.
 * 감시는 창마다 한 번만 건다. 그리기는 감시가 맡으므로 실행 시점에 기대지 않는다.
 *
 * 다시 실행될 때마다 이 파일의 모듈 상태는 새로 만들어진다. 결과 재사용의 기억이 그때마다 비지 않도록,
 * 처음 실행된 것을 창에 걸어 두고 그 뒤의 실행은 그것을 부르기만 한다.
 */
import { configure, mountAll, refitAll, stats, watch } from '@mdv/web';

interface Started {
  mountAll: typeof mountAll;
  stats: typeof stats;
}
const flags = window as unknown as { __mdv?: Started };

if (!flags.__mdv) {
  flags.__mdv = { mountAll, stats };
  configure({
    // VS Code 의 Mermaid 지원은 도식을 끌어 옮기는 포장으로 감싸고, 그 높이와 위치를 문서의 폭에서 잰 값으로 박아 둔다.
    // 보이지 않는 조각 안에서 잰 높이는 0이다. 칸에 놓는 복사본에서는 포장을 풀어 도식의 크기를 따르게 한다
    prepareClone(body) {
      body.querySelectorAll<HTMLElement>('.mermaid-wrapper').forEach((wrapper) => {
        wrapper.style.height = '';
        wrapper.style.overflow = 'visible';
        wrapper.style.cursor = '';
        wrapper.removeAttribute('tabindex');
        const content = wrapper.querySelector<HTMLElement>('.mermaid-content');
        if (content) content.style.transform = '';
      });
    },
  });
  watch(document);
  window.addEventListener('resize', () => refitAll(document));
  window.addEventListener('vscode.markdown.updateContent', () => {
    try {
      flags.__mdv?.mountAll(document);
    } catch (error) {
      console.error('[mdv] 미리보기에 그리지 못했다', error);
    }
  });
}
