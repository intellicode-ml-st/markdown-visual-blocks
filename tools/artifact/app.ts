/**
 * artifact 페이지에서 도는 앱. 가이드 두 쪽과 플레이그라운드를 한 페이지 안에서 오간다.
 *
 * 저장소의 플레이그라운드(tools/guide/playground.ts)와 같은 규칙으로 그리되, artifact 샌드박스에 맞춰 바꾼 것:
 * - 쪽 사이 이동과 "직접 고쳐 보기" 는 주소에 내용을 담지 않고 같은 페이지 안에서 한다(#이름만 주소로 오간다).
 * - "주소 복사" 대신 "내용 복사", 내려받기 대신 결과 칸 + [복사]. 클립보드가 막히면 글을 선택해 두고 알린다.
 * - 숨긴 쪽의 블록은 잴 수 없으므로 그 쪽을 처음 보일 때 그린다. 그래서 문서 전체를 지켜보는 watch 는 쓰지 않는다.
 *
 * 빌드가 이 파일을 태그 폴더로 복사해 묶는다. 가져오는 것은 ids.mts, 화면 실행부, Markdown 연결부, markdown-it 뿐이다.
 */
import MarkdownIt from 'markdown-it';
import { extendMarkdownIt } from '../../packages/markdown/src/index';
import {
  BLOCK_SELECTOR,
  convertDocument,
  convertedPage,
  mountAll,
  refitAll,
} from '../../packages/web/src/index';
import { ACT, IDS, PAGES, STORE_KEY, type PageName } from './ids.mts';

interface Example {
  label: string;
  source: string;
}

/** 전용 블록 울타리가 있으면 Markdown 문서로, 없으면 블록 하나의 내용으로 본다 */
const isDocument = (text: string): boolean => /^\s*(```+|~~~+)\s*mdv\b/m.test(text);
const asDocument = (text: string): string => (isDocument(text) ? text : '`````mdv\n' + text + '\n`````\n');
const isPage = (name: string): name is PageName => (PAGES as readonly string[]).includes(name);

/** 앱을 시작하고, 창에 건 처리를 떼는 함수를 돌려준다 */
export function startApp(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  const $ = <T extends HTMLElement>(id: string): T => doc.getElementById(id) as T;
  const input = $<HTMLTextAreaElement>(IDS.input);
  const output = $(IDS.output);
  const picker = $<HTMLSelectElement>(IDS.picker);
  const status = $(IDS.status);
  const result = $(IDS.result);
  const resultText = $<HTMLTextAreaElement>(IDS.resultText);
  const playground = $('playground');
  const md = extendMarkdownIt(new MarkdownIt({ html: false, linkify: true }));
  let examples: Example[] = [];
  try {
    examples = JSON.parse($(IDS.examples).textContent ?? '[]') as Example[];
  } catch {
    // 예제 목록이 깨졌으면 예제 없이 연다
  }
  const say = (text: string): void => {
    status.textContent = text;
  };

  function draw(): void {
    const text = input.value;
    try {
      if (isDocument(text)) {
        output.innerHTML = md.render(text);
        say('Markdown 문서로 읽었습니다. 줄 번호는 문서 기준입니다.');
      } else {
        // 울타리 줄이 한 줄 앞에 붙으므로 줄 번호를 하나 당긴다
        output.innerHTML = md
          .render(asDocument(text))
          .replace(/data-mdv-line="(\d+)"/g, (_, n: string) => `data-mdv-line="${Number(n) - 1}"`);
        say('블록 하나의 내용으로 읽었습니다. ```mdv 울타리를 적으면 문서로 읽습니다.');
      }
      if (!playground.hidden) mountAll(doc, new Set(), output);
    } catch (error) {
      output.textContent = String(error);
    }
  }

  let timer = 0;
  function changed(): void {
    result.hidden = true;
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      draw();
      try {
        win.localStorage.setItem(STORE_KEY, input.value);
      } catch {
        // 저장소를 못 쓰는 환경에서는 저장만 건너뛴다
      }
    }, 150);
  }

  function load(text: string): void {
    input.value = text;
    result.hidden = true;
    draw();
  }

  function initial(): string {
    try {
      const saved = win.localStorage.getItem(STORE_KEY);
      if (saved) return saved;
    } catch {
      // 위와 같다
    }
    return examples[0]?.source ?? 'box 안녕하세요';
  }

  /** 클릭한 그 자리에서 클립보드에 쓴다. 막히면 글을 선택해 두고 직접 복사하게 한다 */
  function copy(text: string, from: HTMLTextAreaElement, done: string, where: string): void {
    const fail = (): void => {
      from.focus();
      from.select();
      say(`복사하지 못했습니다. ${where}에서 직접 선택해 복사하십시오.`);
    };
    try {
      const clipboard = win.navigator.clipboard as Clipboard | undefined;
      if (!clipboard) return fail();
      clipboard.writeText(text).then(() => say(done), fail);
    } catch {
      fail();
    }
  }

  function addTryButtons(section: HTMLElement): void {
    for (const block of section.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)) {
      const source = block.querySelector('.mdv-source');
      if (!source || source.querySelector('.try')) continue;
      // 소개 쪽의 첫 그림과 갤러리 칸은 틀에 자기 단추가 있다
      if (block.closest('figure')?.querySelector(`[data-act="${ACT.open}"]`)) continue;
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'try';
      button.textContent = '직접 고쳐 보기';
      button.addEventListener('click', () => {
        load(block.dataset.mdvSource ?? '');
        navigate('playground');
      });
      source.appendChild(button);
    }
  }

  /** 소개 쪽 틀의 단추: 예시를 플레이그라운드로 가져가거나(open), 첫 그림의 원문을 펼치고 접는다(source) */
  function act(event: Event): void {
    const target = (event.target as Element | null)?.closest?.('[data-act]');
    const fig = target?.closest('figure');
    const block = fig?.querySelector<HTMLElement>(BLOCK_SELECTOR);
    if (!target || !fig || !block) return;
    const what = target.getAttribute('data-act');
    if (what === ACT.open) {
      load(block.dataset.mdvSource ?? '');
      navigate('playground');
    } else if (what === ACT.source) {
      const open = fig.classList.toggle('show-source');
      target.setAttribute('aria-expanded', String(open));
      target.textContent = open ? '원문 접기' : '원문 보기';
      refitAll(doc);
    }
  }

  function show(page: PageName): void {
    for (const name of PAGES) $(name).hidden = name !== page;
    for (const tab of doc.querySelectorAll<HTMLElement>('a.tab')) {
      if (tab.getAttribute('href') === `#${page}`) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    const section = $(page);
    // 이미 그린 블록은 다시 그리지 않는다. 숨어 있다 처음 보이는 블록만 여기서 그린다
    mountAll(doc, new Set(), page === 'playground' ? output : section);
    if (page !== 'playground') addTryButtons(section);
    refitAll(doc);
  }

  function route(): void {
    let name = '';
    try {
      name = decodeURIComponent(win.location.hash.slice(1));
    } catch {
      // 깨진 주소는 첫 쪽으로 본다
    }
    const target = name && !isPage(name) ? doc.getElementById(name) : null;
    const page = target?.closest('section')?.id ?? '';
    if (!target || !isPage(page)) {
      // 쪽 이름이 아니면(모르는 주소, 빈 주소) 첫 쪽. 탭은 숨은 구역을 가리키는 링크라 브라우저가
      // 스크롤하지 않으므로, 앞 쪽의 위치에 남지 않게 맨 위로 올린다
      show(isPage(name) ? name : PAGES[0]);
      win.scrollTo?.(0, 0);
      return;
    }
    show(page);
    target.scrollIntoView?.();
  }

  function navigate(page: PageName): void {
    if (win.location.hash !== `#${page}`) win.location.hash = page;
    show(page);
    win.scrollTo?.(0, 0);
  }

  examples.forEach((example, i) => {
    const option = doc.createElement('option');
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
  $(IDS.copy).addEventListener('click', () => copy(input.value, input, '내용을 복사했습니다.', '입력 칸'));
  $(IDS.resultCopy).addEventListener('click', () =>
    copy(resultText.value, resultText, '변환한 HTML 을 복사했습니다.', '결과 칸'),
  );

  /** 변환은 0.4초 넘게 걸린다. 그 사이 입력이 바뀌면 지난 입력의 결과를 버린다 */
  let ticket = 0;
  $(IDS.convert).addEventListener('click', () => {
    const text = input.value;
    const mine = ++ticket;
    say('변환하는 중입니다.');
    convertDocument(doc, md.render(asDocument(text)))
      .then(({ html, warnings }) => {
        if (mine !== ticket) return;
        if (input.value !== text) {
          say('변환하는 사이 입력이 바뀌어 결과를 버렸습니다. 다시 누르십시오.');
          return;
        }
        resultText.value = convertedPage('playground', html);
        result.hidden = false;
        say(`변환했습니다.${warnings > 0 ? ` 경고 ${warnings}건.` : ''} 결과 칸의 [복사]로 가져가십시오.`);
      })
      .catch((error: unknown) => say(`변환하지 못했습니다. ${String(error)}`));
  });

  const refit = (): void => refitAll(doc);
  const intro = $('intro');
  win.addEventListener('hashchange', route);
  win.addEventListener('resize', refit);
  intro.addEventListener('click', act);
  input.value = initial();
  route();
  draw();

  return () => {
    win.removeEventListener('hashchange', route);
    win.removeEventListener('resize', refit);
    intro.removeEventListener('click', act);
    win.clearTimeout(timer);
  };
}
