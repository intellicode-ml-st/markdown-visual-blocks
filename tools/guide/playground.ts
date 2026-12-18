/**
 * 플레이그라운드. 왼쪽에 적으면 오른쪽에 바로 그린다.
 * 미리보기와 같은 연결부(Markdown 처리)와 화면 실행부를 브라우저 안에서 그대로 돌린다.
 */
import { embedSample } from './sample-image';
import MarkdownIt from 'markdown-it';
import {
  convertDocument,
  convertedPage,
  mountAll,
  refitAll,
  resetGuides,
  watch,
} from '../../packages/web/src/index';
import { extendMarkdownIt } from '../../packages/markdown/src/index';
import { fenced, isDocument } from './fences.mts';

interface Example {
  label: string;
  source: string;
}

const STORE = 'mdv-playground';
const md = extendMarkdownIt(new MarkdownIt({ html: false, linkify: true }));
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const input = $<HTMLTextAreaElement>('pg-input');
const output = $('pg-out');
const picker = $<HTMLSelectElement>('pg-examples-list');
const status = $('pg-status');
const examples = JSON.parse($('pg-examples').textContent ?? '[]') as Example[];

/**
 * 전용 블록 울타리가 있으면 Markdown 문서로, 없으면 블록 하나의 내용으로 본다. 판별은 가이드 빌드와 같은
 * markdown-it 규칙(fences.mts)으로 한다. 블록 하나의 내용은 그 안의 어떤 백틱 줄보다 긴 울타리로 감싼다
 * (울타리 줄 하나가 앞에 붙는다). 판별(isDocument)과 감싸기(fenced)는 미리보기와 HTML 변환이 같이 쓴다.
 * 이 함수는 HTML 변환이 쓰고, 미리보기는 감싼 줄만큼 줄 번호를 당겨야 해서 둘을 직접 부른다
 */
const asDocument = (text: string): string => (isDocument(text) ? text : fenced(text));

const renderSource = (source: string) => embedSample(md.render(source));

function draw(): void {
  const text = input.value;
  try {
    if (isDocument(text)) {
      output.innerHTML = renderSource(text);
      status.textContent = 'Markdown 문서로 읽었습니다. 줄 번호는 문서 기준입니다.';
    } else {
      // 울타리 줄이 한 줄 앞에 붙으므로 줄 번호를 하나 당긴다
      output.innerHTML = renderSource(fenced(text)).replace(
        /data-mdv-line="(\d+)"/g,
        (_, n: string) => `data-mdv-line="${Number(n) - 1}"`,
      );
      status.textContent = '블록 하나의 내용으로 읽었습니다. ```mdv 울타리를 적으면 문서로 읽습니다.';
    }
    mountAll(document);
  } catch (error) {
    output.textContent = String(error);
  }
}

function save(text: string): void {
  try {
    localStorage.setItem(STORE, text);
  } catch {
    // 저장소를 못 쓰는 환경에서는 저장만 건너뛴다
  }
}

/** 고친 뒤 0.15초 동안 더 고치지 않으면 그리고 저장한다. 기다리는 중이 아니면 0 */
let timer = 0;
function changed(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = 0;
    draw();
    save(input.value);
  }, 150);
}

/**
 * 새 원문(예제, 주소)을 연다. 아직 저장하지 않은 편집은 바꾸기 전에 저장하고 기다리던 타이머를 거둔다.
 * 두면 늦게 도는 타이머가 바뀐 입력 칸(예제)을 저장해 고친 글을 덮는다
 */
function load(text: string): void {
  if (timer !== 0) {
    window.clearTimeout(timer);
    timer = 0;
    save(input.value);
  }
  resetGuides(document);
  input.value = text;
  draw();
}

examples.forEach((example, i) => {
  const option = document.createElement('option');
  option.value = String(i);
  option.textContent = example.label;
  picker.appendChild(option);
});
picker.addEventListener('change', () => {
  const example = examples[Number(picker.value)];
  if (example) load(example.source);
  picker.value = '';
});

input.addEventListener('input', changed);
input.addEventListener('keydown', (event) => {
  // Tab 은 공백 두 칸. 문법이 탭 문자를 받지 않는다
  if (event.key !== 'Tab' || event.shiftKey) return;
  event.preventDefault();
  input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
  changed();
});

$('pg-link').addEventListener('click', () => {
  const url = `${location.href.split('#')[0]}#src=${encodeURIComponent(input.value)}`;
  history.replaceState(null, '', url);
  void navigator.clipboard?.writeText(url).then(
    () => (status.textContent = '이 내용을 여는 주소를 복사했습니다.'),
    () => (status.textContent = '주소 창의 주소를 복사해 쓰십시오.'),
  );
});

/** 지금 내용을 HTML 파일 하나로 내려받는다. 전용 블록은 그림으로 들어간다 (ADR-024) */
$('pg-convert').addEventListener('click', () => {
  const text = input.value;
  status.textContent = '변환하는 중입니다.';
  convertDocument(document, renderSource(asDocument(text)))
    .then(({ html, warnings }) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([convertedPage('playground', html)], { type: 'text/html' }));
      link.download = 'playground_converted.html';
      link.click();
      URL.revokeObjectURL(link.href);
      status.textContent = `playground_converted.html 을 내려받았습니다.${warnings > 0 ? ` (경고 ${warnings}건)` : ''}`;
    })
    .catch((error: unknown) => (status.textContent = `변환하지 못했습니다. ${String(error)}`));
});

function initial(): string {
  const hash = /^#src=(.*)$/s.exec(location.hash);
  if (hash) {
    try {
      return decodeURIComponent(hash[1] ?? '');
    } catch {
      // 깨진 주소는 무시한다
    }
  }
  try {
    const saved = localStorage.getItem(STORE);
    if (saved) return saved;
  } catch {
    // 위와 같다
  }
  return examples[0]?.source ?? 'box 안녕하세요';
}

watch(document);
window.addEventListener('resize', () => refitAll(document));
window.addEventListener('hashchange', () => load(initial()));
load(initial());
