/**
 * 개발용 미리보기의 화면. 문서를 받아 VS Code 와 같은 순서로 그린다:
 * markdown-it 에 문서 공통부를 꽂아 블록 자리를 만들고, 화면 실행부가 그린다.
 * 블록 밖의 글과 칸 안의 Markdown 은 호스트가 아니라 여기 묶인 markdown-it 이 그린다. 그래서 호스트의 화면과 같다는 보장이 없다.
 */
import MarkdownIt from 'markdown-it';
import { extendMarkdownIt } from '../../packages/markdown/src/index';
import { BLOCK_SELECTOR, FRAGMENT_CSS, mountAll } from '../../packages/web/src/index';
import { publish, summarize } from './summary';

const md = extendMarkdownIt(new MarkdownIt({ html: false, linkify: true }));
const target = document.getElementById('mdv-preview-doc') as HTMLElement;
const once = new URLSearchParams(location.search).has('once');
const errors: string[] = [];
/** 이미지를 기다리는 한도. 넘으면 못 읽은 것으로 보고 넘어간다 */
const IMAGE_WAIT_MS = 5000;
const SETTLE_MS = 150;

window.addEventListener('error', (event) => errors.push(String(event.message)));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

const style = document.createElement('style');
style.textContent = FRAGMENT_CSS;
document.head.appendChild(style);

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** 화면의 이미지가 다 읽히거나 실패할 때까지 기다린다 */
function imagesSettled(): Promise<void> {
  const pending = Array.from(document.images).filter((image) => !image.complete);
  if (pending.length === 0) return Promise.resolve();
  const all = Promise.all(
    pending.map(
      (image) =>
        new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => resolve(), { once: true });
        }),
    ),
  ).then(() => undefined);
  return Promise.race([all, wait(IMAGE_WAIT_MS)]);
}

let round = 0;
async function draw(): Promise<void> {
  const mine = ++round;
  publish(document, summarize(document, errors, false));
  try {
    const response = await fetch('/doc', { cache: 'no-store' });
    const { text } = (await response.json()) as { text: string };
    target.innerHTML = md.render(text);
    mountAll(document);
    await imagesSettled();
    // 이미지가 읽힌 뒤에는 전부 다시 잰다. 늦은 다시 배치에 기대지 않는다
    mountAll(document, new Set(document.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)));
    await wait(SETTLE_MS);
  } catch (error) {
    errors.push(String(error));
  }
  // 그리는 사이에 문서가 또 바뀌었으면 그쪽이 끝을 알린다
  if (mine === round) publish(document, summarize(document, errors, true));
}

void draw();
// 한 번 실행에서는 알림을 듣지 않는다. 열어 둔 연결이 끝을 흐리지 않게 한다
if (!once) new EventSource('/events').addEventListener('message', () => void draw());
