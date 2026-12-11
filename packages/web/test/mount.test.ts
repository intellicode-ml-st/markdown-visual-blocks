// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { mountAll, stats } from '../src/mount';

/** 미리보기 연결부가 만드는 블록 자리와 같은 모양 */
function place(id: string, line: number, source: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'mdv-block';
  wrapper.dataset.mdvId = id;
  wrapper.dataset.mdvLine = String(line);
  wrapper.dataset.mdvSource = source;
  wrapper.innerHTML =
    '<div class="mdv-source"><pre><code></code></pre></div><div class="mdv-fragments" hidden></div>';
  wrapper.querySelector('code')!.textContent = source;
  document.body.appendChild(wrapper);
  return wrapper;
}

/** 화면이 바뀐 횟수를 센다 */
async function changesDuring(run: () => void): Promise<number> {
  let count = 0;
  const observer = new MutationObserver((records) => (count += records.length));
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  run();
  await new Promise((resolve) => setTimeout(resolve, 0));
  observer.disconnect();
  return count;
}

describe('화면 실행부', () => {
  it('보이는 설정 블록이 있어도 둘째 실행은 화면을 건드리지 않는다', async () => {
    document.body.innerHTML = '';
    const config = place('b0', 2, 'config\nfill: lightyellow');
    const box = place('b5', 7, 'box 가');
    mountAll(document);
    expect(config.querySelector('.mdv-view')).toBeNull();
    expect(box.querySelector('.mdv-view')).not.toBeNull();

    const mounts = stats.mounts;
    expect(await changesDuring(() => mountAll(document))).toBe(0);
    expect(stats.mounts).toBe(mounts);
  });

  it('설정 블록의 내용이 바뀌면 다시 처리한다', () => {
    document.body.innerHTML = '';
    const config = place('b0', 2, 'config\nfill: lightyellow');
    place('b5', 7, 'box 가');
    mountAll(document);
    const mounts = stats.mounts;
    config.dataset.mdvSource = 'config\n없는키: 1';
    mountAll(document);
    expect(stats.mounts).toBe(mounts + 1);
    expect(config.querySelector('.mdv-warnings')).not.toBeNull();
  });

  it('호스트가 자리를 새로 만들면 다시 처리한다', () => {
    document.body.innerHTML = '';
    place('b0', 2, 'config\nfill: lightyellow');
    mountAll(document);
    const mounts = stats.mounts;
    document.body.innerHTML = '';
    place('b0', 2, 'config\nfill: lightyellow');
    mountAll(document);
    expect(stats.mounts).toBe(mounts + 1);
  });
});

describe('불러오지 못한 이미지', () => {
  const waitFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  function placeImage(source: string): HTMLElement {
    const wrapper = place('b0', 2, source);
    wrapper.querySelector('.mdv-fragments')!.innerHTML =
      '<div data-mdv-slot="b0:0" data-mdv-kind="image"><p><img src="./none.png"></p></div>';
    return wrapper;
  }

  it('호스트가 이미지를 불러오지 못하면 그 줄에 경고한다', async () => {
    document.body.innerHTML = '';
    const wrapper = placeImage('cols\n  box 가\n  image ./none.png');
    mountAll(document);
    expect(wrapper.querySelector('.mdv-warnings')).toBeNull();

    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    const warnings = wrapper.querySelector('.mdv-warnings');
    expect(warnings?.textContent).toContain('MDV5005');
    expect(warnings?.textContent).toContain('(줄 4)');
    expect(warnings?.textContent).toContain('./none.png');
    // 그림은 그대로 그려져 있다
    expect(wrapper.querySelector('.mdv-view')).not.toBeNull();

    // 다시 그린 복사본이 같은 실패를 알려 와도 되풀이하지 않는다
    const mounts = stats.mounts;
    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    expect(stats.mounts).toBe(mounts);
  });

  it('경로를 고치면 지난 실패를 잊는다', async () => {
    document.body.innerHTML = '';
    const wrapper = placeImage('image ./none.png');
    mountAll(document);
    wrapper.querySelector('.mdv-view img')!.dispatchEvent(new Event('error'));
    await waitFrame();
    expect(wrapper.querySelector('.mdv-warnings')).not.toBeNull();

    wrapper.dataset.mdvSource = 'image ./fixed.png';
    mountAll(document);
    expect(wrapper.querySelector('.mdv-warnings')).toBeNull();
  });
});
