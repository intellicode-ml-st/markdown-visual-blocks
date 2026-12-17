/**
 * artifact 페이지에서 도는 앱. 가이드 두 쪽과 플레이그라운드를 한 페이지 안에서 오간다.
 *
 * 저장소의 플레이그라운드(tools/guide/playground.ts)와 같은 규칙으로 그리되, artifact 샌드박스에 맞춰 바꾼 것:
 * - 쪽 사이 이동과 "직접 고쳐 보기" 는 주소에 내용을 담지 않고 같은 페이지 안에서 한다(#이름만 주소로 오간다).
 * - "주소 복사" 대신 "내용 복사", 내려받기 대신 결과 칸 + [복사]. 클립보드가 막히면 글을 선택해 두고 알린다.
 * - 숨긴 쪽의 블록은 잴 수 없으므로 그 쪽을 처음 보일 때 그린다. 그래서 문서 전체를 지켜보는 watch 는 쓰지 않는다.
 *
 * - 소개 쪽 첫 그림이 타이핑 틀이면, 틀이 화면에 들어와 있는 동안 사례들을 되풀이해 쳐 보인다(hero.ts).
 *   다른 쪽으로 가거나 화면 밖으로 나가거나 탭이 가려지면 멈추고, 돌아오면 지금 사례를 처음부터 친다.
 *   사용자가 멈춰 둔 것은 그 순간 그대로 두고, [재생]을 누르면 그 자리부터 잇는다.
 *
 * 빌드가 이 파일을 태그 폴더로 복사해 묶는다. 가져오는 것은 ids.mts, hero.ts, definitions.mts, fences.mts, 화면 실행부,
 * Markdown 연결부, markdown-it 뿐이다.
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
import { withDefinitions } from './definitions.mts';
import { fenced, isDocument } from './fences.mts';
import { startHero, type HeroCase, type HeroPlayer } from './hero.ts';
import { ACT, IDS, PAGES, STORE_KEY, type PageName } from './ids.mts';

// 예전 태그에는 가이드의 sample-image 모듈이 없어 그 모듈을 직접 가져올 수 없다.
declare const GUIDE_SAMPLE_PNG: string;

interface Example {
  label: string;
  source: string;
}

/** 블록 하나의 내용은 그 안의 어떤 백틱 줄보다 긴 울타리로 감싼다(울타리 줄 하나가 앞에 붙는다) */
const asDocument = (text: string): string => (isDocument(text) ? text : fenced(text));
/**
 * 블록 하나라고 알고 여는 원문(소개 쪽의 그림). 입력 칸은 울타리가 보이면 문서로 읽으므로, md 본문에 울타리를
 * 적은 블록은 감싸서 연다. 그 밖에는 블록 내용 그대로(예제 목록과 같은 모양)
 */
const asOpened = (source: string): string => (isDocument(source) ? fenced(source) : source);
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

  /** 입력을 그린 HTML. 블록 하나의 내용이면 울타리 줄이 한 줄 앞에 붙으므로 줄 번호를 하나 당긴다(미리보기와 변환이 같이 쓴다) */
  function rendered(text: string): string {
    const html = md.render(asDocument(text));
    const embedded =
      typeof GUIDE_SAMPLE_PNG !== 'undefined' && GUIDE_SAMPLE_PNG
        ? html.replaceAll('<img src="../../examples/assets/fig-a.png"', `<img src="${GUIDE_SAMPLE_PNG}"`)
        : html;
    return isDocument(text)
      ? embedded
      : embedded.replace(/data-mdv-line="(\d+)"/g, (_, n: string) => `data-mdv-line="${Number(n) - 1}"`);
  }

  function draw(): void {
    const text = input.value;
    try {
      output.innerHTML = rendered(text);
      say(
        isDocument(text)
          ? 'Markdown 문서로 읽었습니다. 줄 번호는 문서 기준입니다.'
          : '블록 하나의 내용으로 읽었습니다. ```mdv 울타리를 적으면 문서로 읽습니다.',
      );
      if (!playground.hidden) mountAll(doc, new Set(), output);
    } catch (error) {
      output.textContent = String(error);
    }
  }

  function save(text: string): void {
    try {
      win.localStorage.setItem(STORE_KEY, text);
    } catch {
      // 저장소를 못 쓰는 환경에서는 저장만 건너뛴다
    }
  }

  /** 고친 뒤 0.15초 동안 더 고치지 않으면 그리고 저장한다. 기다리는 중이 아니면 0 */
  let timer = 0;
  function changed(): void {
    result.hidden = true;
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      timer = 0;
      draw();
      save(input.value);
    }, 150);
  }

  /**
   * 새 원문(예제, 직접 고쳐 보기)을 연다. 아직 저장하지 않은 편집은 바꾸기 전에 저장하고 기다리던 타이머를 거둔다.
   * 두면 늦게 도는 타이머가 바뀐 입력 칸(예제)을 저장해 고친 글을 덮는다.
   * 앞 그림에서 켠 레이아웃 가이드도 넘기지 않는다. 화면 실행부는 블록이 없는 범위를 그리면 그 범위의 가이드 상태를
   * 버리므로, 빈 칸을 한 번 그린 뒤 연다(가이드가 없는 공개 판에서는 빈 칸을 그리는 것으로 끝난다).
   */
  function load(text: string): void {
    if (timer !== 0) {
      win.clearTimeout(timer);
      timer = 0;
      save(input.value);
    }
    output.replaceChildren();
    mountAll(doc, new Set(), output);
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
        // 다른 블록의 정의를 쓰면 같은 쪽의 정의 블록과 함께 연다(예제 목록과 같은 원문)
        const blocks = [...section.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)].map(
          (b) => b.dataset.mdvSource ?? '',
        );
        load(withDefinitions(block.dataset.mdvSource ?? '', blocks));
        navigate('playground');
      });
      source.appendChild(button);
    }
  }

  /** 소개 첫 그림의 되풀이. 타이핑 틀과 사례(하나 이상)가 있을 때만 */
  const heroFig = doc.querySelector<HTMLElement>('#intro figure.fig.typing');
  let heroCases: HeroCase[] = [];
  try {
    heroCases = JSON.parse(doc.getElementById(IDS.heroCases)?.textContent ?? '[]') as HeroCase[];
  } catch {
    // 사례 목록이 깨졌으면 빌드가 넣어 둔 첫 사례의 끝 그림만 둔다
  }
  const preview = heroFig?.querySelector<HTMLElement>('.preview');
  const heroEditor = heroFig?.querySelector<HTMLElement>('.editor code');
  const heroPause = heroFig?.querySelector<HTMLElement>(`[data-act="${ACT.pause}"]`);
  const heroChips = heroFig?.querySelector<HTMLElement>('.cases');
  const heroAbout = heroFig?.querySelector<HTMLElement>('.fig-about');
  const heroTag = heroFig?.querySelector<HTMLElement>('.fig-tag');
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  /** 그린 것이 칸보다 크면 칸에 맞춰 줄이고, 줄인 만큼 자리도 줄여 칸 가운데에 놓이게 한다 */
  function fitPreview(box: HTMLElement): void {
    const fit = box.firstElementChild as HTMLElement | null;
    if (!fit) return;
    fit.style.transform = '';
    fit.style.marginBottom = '';
    const style = win.getComputedStyle(box);
    const room =
      box.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
    const height = fit.offsetHeight;
    if (room <= 0 || height <= room) return;
    fit.style.transform = `scale(${room / height})`;
    fit.style.marginBottom = `${room - height}px`;
  }

  /**
   * 미리보기를 이 원문으로 그린다. 쓰다 만 순간에 경고가 나면 직전 그림으로 되돌린다(화면에 그려지기 전이라
   * 깜빡이지 않는다). 경고 칸을 보이지 않으려는 것이고, 그 사실은 미리보기 칸 구석의 꼬리표(.fig-tag)로 알린다.
   * 단계·사례 끝(final)의 그림은 경고가 있어도 그대로 둔다.
   */
  function drawHero(box: HTMLElement, source: string, final: boolean): void {
    if (source === '') {
      box.replaceChildren();
      return;
    }
    const before = [...box.childNodes];
    // 사례의 단계는 언제나 블록 하나의 내용이다(md 본문의 울타리도 그 블록 안의 글)
    box.innerHTML = `<div class="fit">${md.render(fenced(source))}</div>`;
    mountAll(doc, new Set(), box);
    if (!final && box.querySelector('.mdv-warnings')) {
      box.replaceChildren(...before);
      return;
    }
    fitPreview(box);
  }

  function heroCaseChanged(index: number): void {
    const chosen = heroCases[index];
    if (!chosen) return;
    const final = chosen.steps[chosen.steps.length - 1] ?? '';
    if (heroAbout)
      heroAbout.textContent = `${chosen.name} · 원문 ${final.replace(/\n+$/, '').split('\n').length}줄`;
    heroChips
      ?.querySelectorAll('button')
      .forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === index)));
  }

  const hero: HeroPlayer | undefined =
    preview && heroEditor && heroCases.length > 0
      ? startHero({
          cases: heroCases,
          editor: heroEditor,
          reduced,
          timers: { set: (fn, ms) => win.setTimeout(fn, ms), clear: (id) => win.clearTimeout(id) },
          draw: (source, final) => drawHero(preview, source, final),
          onCase: heroCaseChanged,
        })
      : undefined;
  if (hero) {
    heroChips?.replaceChildren(
      ...heroCases.map((chosen, i) => {
        const chip = doc.createElement('button');
        chip.type = 'button';
        chip.dataset.act = ACT.case;
        chip.dataset.case = String(i);
        chip.textContent = chosen.name;
        chip.setAttribute('aria-pressed', String(i === 0));
        return chip;
      }),
    );
    if (heroPause) heroPause.hidden = reduced;
    // 치지 않으면 숨기는 경고도 없다
    if (heroTag) heroTag.hidden = reduced;
    heroCaseChanged(0);
  }
  /** 단추 글이 할 일을 말한다(일시 정지, 재생). 글이 바뀌므로 눌림 상태(aria-pressed)는 두지 않는다 */
  function heroPaused(on: boolean): void {
    if (heroPause) heroPause.textContent = on ? '재생' : '일시 정지';
  }

  /** 소개 쪽이 보이는 동안 틀이 화면에 들어와 있고 탭이 보이면 돈다. 사용자가 멈춰 두었으면 그대로 */
  const HERO_ENTER = 0.3;
  let heroOn = false;
  let inView = false;
  let watcher: IntersectionObserver | undefined;
  function heroGo(): void {
    if (hero && inView && doc.visibilityState !== 'hidden' && !hero.paused()) hero.play();
  }
  /** 보이지 않게 되면 끝 상태로 둔다. 사용자가 멈춰 둔 것은 그 순간 그대로(재생하면 그 자리부터 잇는다) */
  function heroHalt(): void {
    if (hero && !hero.paused()) hero.stop();
  }
  function heroVisibility(): void {
    if (doc.visibilityState === 'hidden') heroHalt();
    else heroGo();
  }
  function heroShown(): void {
    if (!hero || !heroFig || heroOn) return;
    heroOn = true;
    doc.addEventListener('visibilitychange', heroVisibility);
    const Observer = win.IntersectionObserver as typeof IntersectionObserver | undefined;
    if (!Observer) {
      inView = true;
      return heroGo();
    }
    // 0.3 이상 보이면 들어온 것, 다 나가야(0) 나간 것. 0 도 문턱으로 두어야 조금 보이던 틀이 다 나갈 때 알려 준다
    watcher = new Observer(
      (entries) => {
        const ratio = Math.max(0, ...entries.map((e) => (e.isIntersecting ? e.intersectionRatio : 0)));
        if (ratio === 0) {
          inView = false;
          heroHalt();
        } else if (ratio >= HERO_ENTER && !inView) {
          inView = true;
          heroGo();
        }
      },
      { threshold: [0, HERO_ENTER] },
    );
    watcher.observe(heroFig);
  }
  function heroHidden(): void {
    if (!heroOn) return;
    heroOn = false;
    inView = false;
    watcher?.disconnect();
    watcher = undefined;
    doc.removeEventListener('visibilitychange', heroVisibility);
    heroHalt();
  }

  /**
   * 소개 쪽 틀의 단추: 예시를 플레이그라운드로 가져가거나(open), 첫 그림의 원문을 펼치고 접거나(source),
   * 첫 그림을 멈추거나 잇고(pause), 사례를 고른다(case). 타이핑 틀의 open 은 지금 사례의 끝 원문을 연다
   */
  function act(event: Event): void {
    const target = (event.target as Element | null)?.closest?.('[data-act]');
    const fig = target?.closest('figure');
    if (!target || !fig) return;
    const what = target.getAttribute('data-act');
    // 누른 것은 보고 있다는 뜻이다. 조금만 보이는 채로 눌렀다가 더 들어와도 처음부터 다시 치지 않게 한다
    if (what === ACT.pause && hero) {
      if (hero.paused()) {
        inView = true;
        hero.resume();
      } else hero.pause();
      return heroPaused(hero.paused());
    }
    if (what === ACT.case && hero) {
      const index = Number(target.getAttribute('data-case'));
      if (reduced || hero.paused()) return hero.show(index);
      inView = true;
      hero.play(index);
      return;
    }
    const block = fig.querySelector<HTMLElement>(BLOCK_SELECTOR);
    if (what === ACT.open) {
      const source = hero && fig === heroFig ? hero.final() : block?.dataset.mdvSource;
      if (source === undefined) return;
      load(asOpened(source));
      navigate('playground');
    } else if (what === ACT.source && block) {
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
    // 숨은 동안 그린 그림은 칸 높이를 잴 수 없어 줄이지 못했다. 보이게 된 지금 맞춘다
    if (page === 'intro' && preview) fitPreview(preview);
    if (page === 'intro') heroShown();
    else heroHidden();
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
    convertDocument(doc, rendered(text))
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

  const refit = (): void => {
    refitAll(doc);
    if (preview) fitPreview(preview);
  };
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
    heroHidden();
  };
}
