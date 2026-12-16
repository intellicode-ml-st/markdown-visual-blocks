/**
 * 소개 쪽의 모양. 소개 전용 문구(tools/artifact/intro.md)에 판의 그림을 채워 그린 HTML 을
 * 편집 디자인풍 랜딩 페이지(격자 바탕, 큰 세리프 제목, FIG 틀, 강조 한 색)로 다시 짠다.
 * 구역은 문구 파일의 ## 이름(intro.mts 의 SECTIONS)으로 알아본다. 판마다 바뀌는 사실(그리는 것, 쓰는 곳과 조건,
 * 알림)은 태그 README 에서 읽는다. 찾는 모양이 없으면 그 부분은 평범한 문서로 두고 멈추지 않는다.
 */
import { Window } from 'happy-dom';
import { ACT } from './ids.mts';
import { SECTIONS } from './intro.mts';

export interface LandingOptions {
  /** 라벨 띠의 판 */
  tag: string;
  /** 설치 방법 단추가 갈 곳 (사용 가이드의 설치 제목) */
  install: string;
  /** 그 판 README 전체의 주소 */
  readme: string;
  /** 첫 그림을 타이핑 틀(왼쪽 편집기, 오른쪽 미리보기)로. 단계 목록은 compose 가 따로 싣고 app 이 재생한다 */
  typing?: boolean;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 라벨 띠에 올릴 만큼 짧은 굵은 글 */
const SHORT = 10;
const num = (n: number): string => String(n).padStart(2, '0');
const sourceOf = (block: Element): string => block.getAttribute('data-mdv-source') ?? '';
/** 원문 줄 수. 코드 울타리의 내용은 줄바꿈으로 끝난다 */
const lineCount = (source: string): number => source.replace(/\n+$/, '').split('\n').length;

/** 맨 앞(빈 글 제외)이 굵은 글이고 그 뒤에 설명이 있는 항목 */
function leadingStrong(li: Element): Element | null {
  const first = [...li.childNodes].find((n) => n.nodeType !== 3 || (n.textContent ?? '').trim() !== '');
  if (!first || first.nodeType !== 1 || (first as Element).tagName !== 'STRONG') return null;
  return words(li).length > words(first as Element).length ? (first as Element) : null;
}
const isPoints = (ul: Element): boolean =>
  ul.children.length > 0 && [...ul.children].every((li) => li.tagName === 'LI' && leadingStrong(li));

/** FIG 틀. caption 은 캡션 줄의 HTML, items 는 틀 안으로 옮길 요소 */
function figure(doc: Document, caption: string, items: Element[]): Element {
  const fig = doc.createElement('figure');
  fig.className = 'fig';
  fig.innerHTML = `<figcaption>${caption}</figcaption><div class="fig-body"></div>`;
  const body = fig.querySelector('.fig-body') as Element;
  for (const item of items) body.appendChild(item);
  return fig;
}

const ctaHtml = (install: string): string =>
  '<div class="cta" role="navigation" aria-label="바로 가기"><a href="#playground">바로 써 보기</a>' +
  `<a href="#syntax">문법 가이드</a><a href="${esc(install)}">설치 방법</a></div>`;

/** html 을 anchor 바로 뒤에 순서대로 넣는다. happy-dom 의 insertAdjacentHTML('afterend') 는 여러 요소를 거꾸로 넣는다 */
function insertAfter(anchor: Element, html: string): void {
  const holder = anchor.ownerDocument.createElement('div');
  holder.innerHTML = html;
  anchor.after(...holder.childNodes);
}

/** ## 이름 하나에 딸린 요소들 (다음 ## 앞까지) */
interface Section {
  head: Element;
  body: Element[];
}
function sectionsOf(root: Element): Map<string, Section> {
  const found = new Map<string, Section>();
  let current: Section | null = null;
  for (const el of [...root.children]) {
    if (el.tagName === 'H2') {
      current = { head: el, body: [] };
      found.set(words(el), current);
    } else current?.body.push(el);
  }
  return found;
}
/** 제목(h3)마다 딸린 블록 하나 */
function figuresOf(section: Section | undefined): { name: string; heading: Element; block: Element }[] {
  return (section?.body ?? []).flatMap((el) => {
    const block = el.nextElementSibling;
    return el.tagName === 'H3' && block?.classList.contains('mdv-block')
      ? [{ name: words(el), heading: el, block }]
      : [];
  });
}

/** **전**: … 과 **후**: … 가 각자 예시 하나를 거느린 짝을 FIG nA, nB 로 나란히 */
function pairBeforeAfter(root: Element, doc: Document, start: number): void {
  const marked = (el: Element | null, word: string): boolean =>
    el?.tagName === 'P' && el.firstElementChild?.tagName === 'STRONG' && words(el.firstElementChild) === word;
  const example = (el: Element | null): boolean =>
    !!el && (el.tagName === 'PRE' || el.classList.contains('mdv-block'));
  let n = start;
  for (const before of [...root.querySelectorAll(':scope > p')]) {
    const a = before.nextElementSibling;
    const after = a?.nextElementSibling ?? null;
    const b = after?.nextElementSibling ?? null;
    if (!marked(before, '전') || !example(a) || !marked(after, '후') || !example(b)) continue;
    const pair = doc.createElement('div');
    pair.className = 'ba';
    root.insertBefore(pair, before);
    const at = num(n++);
    pair.appendChild(figure(doc, `<span><b>FIG. ${at}A</b> · 전</span>`, [before, a as Element]));
    pair.insertAdjacentHTML('beforeend', '<div class="arrow" aria-hidden="true">→</div>');
    pair.appendChild(figure(doc, `<span><b>FIG. ${at}B</b> · 후</span>`, [after as Element, b as Element]));
  }
}

/** 항목마다 굵은 글로 시작하는 목록은 칸으로. 굵은 글 뒤의 쌍점은 뗀다(굵은 글이 칸의 제목이 된다) */
function markPoints(root: Element): void {
  for (const ul of [...root.querySelectorAll('ul')]) {
    if (!isPoints(ul)) continue;
    ul.classList.add('points');
    for (const li of [...ul.children]) {
      const rest = leadingStrong(li)?.nextSibling;
      if (rest?.nodeType === 3) rest.textContent = (rest.textContent ?? '').replace(/^\s*:\s*/, ' ');
    }
  }
}

/** README 지원 표의 줄들 [대상, 조건(마지막 칸)] */
function supportRows(readme: Element): [string, string][] {
  const support = [...readme.querySelectorAll('h2')].find((h) => words(h).includes('지원'));
  let table: Element | null = support?.nextElementSibling ?? null;
  while (table && table.tagName !== 'TABLE' && table.tagName !== 'H2') table = table.nextElementSibling;
  if (table?.tagName !== 'TABLE') return [];
  return [...table.querySelectorAll('tbody tr')].map((tr) => [
    words(tr.firstElementChild),
    words(tr.lastElementChild),
  ]);
}

/** 라벨 띠: 그리는 것(README 의 짧은 굵은 글 목록), 쓰는 곳(README 지원 표의 첫 칸), 판 */
function specs(readme: Element, tag: string): string {
  const rows: [string, string][] = [];
  const draws = [...readme.querySelectorAll('ul')].find(
    (ul) => isPoints(ul) && [...ul.children].every((li) => words(leadingStrong(li)).length <= SHORT),
  );
  if (draws) rows.push(['그리는 것', [...draws.children].map((li) => words(leadingStrong(li))).join(' · ')]);
  const used = supportRows(readme).map(([name]) => name);
  if (used.length > 0) rows.push(['쓰는 곳', used.join(' · ')]);
  rows.push(['판', tag]);
  return `<dl class="specs">${rows.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`).join('')}</dl>`;
}

/** 첫 화면: 라벨 띠, 이름, 큰 제목, 부제, 단추, 알림, 첫 그림(FIG. 01, 그림만, 원문은 접어 둔다) */
function makeHero(
  root: Element,
  readme: Element,
  doc: Document,
  options: LandingOptions,
  first?: Section,
): Element {
  const h1 = root.querySelector(':scope > h1') as Element;
  const hero = doc.createElement('div');
  hero.className = 'hero';
  hero.innerHTML = specs(readme, options.tag);
  const text = doc.createElement('div');
  text.className = 'hero-text';
  hero.appendChild(text);

  const name = words(h1);
  const headline = h1.nextElementSibling?.tagName === 'P' ? h1.nextElementSibling : null;
  const sub = headline?.nextElementSibling?.tagName === 'P' ? headline.nextElementSibling : null;
  if (headline) {
    const line = words(headline);
    const comma = line.indexOf(',');
    h1.innerHTML =
      comma > 0 && comma < line.length - 1
        ? `<span class="lead">${esc(line.slice(0, comma + 1))}</span> ${esc(line.slice(comma + 1).trim())}`
        : esc(line);
    headline.remove();
    text.insertAdjacentHTML('beforeend', `<p class="name">${esc(name)}</p>`);
  }
  text.appendChild(h1);
  if (sub) {
    sub.classList.add('sub');
    text.appendChild(sub);
  }
  text.insertAdjacentHTML('beforeend', ctaHtml(options.install));
  // README 의 이름과 첫 제목 사이에 둔 인용은 알림 한 줄로
  for (let at = readme.firstElementChild; at && at.tagName !== 'H2'; at = at.nextElementSibling) {
    if (at.tagName === 'BLOCKQUOTE')
      text.insertAdjacentHTML('beforeend', `<p class="note">${esc(words(at))}</p>`);
  }

  const [lead] = figuresOf(first);
  if (lead) {
    const source = sourceOf(lead.block);
    const title = /^title:\s*(.+)$/m.exec(source)?.[1]?.trim();
    const about = `${title ? `${esc(title)} · ` : ''}원문 ${lineCount(source)}줄`;
    const caption = `<span><b>FIG. 01</b></span>\n<span class="fig-about">${about}</span>`;
    const open = `<button type="button" data-act="${ACT.open}">직접 고쳐 보기</button>`;
    if (options.typing) {
      // 스크립트 없이도, 움직임을 줄여도 끝 그림과 끝 원문이 보이게 미리 채운다. 편집기는 미리보기 블록과 같은
      // 원문이라 읽는 프로그램에는 숨긴다
      const fig = figure(doc, caption, []);
      fig.classList.add('typing');
      const body = fig.querySelector('.fig-body') as Element;
      body.innerHTML =
        `<div class="stage"><div class="editor" aria-hidden="true"><pre><code>${esc(source.replace(/\n+$/, ''))}</code></pre></div>` +
        '<div class="preview"></div><span class="fig-tag" hidden>타이핑 과정에서 발생하는 경고는 숨김</span></div>';
      body.querySelector('.preview')?.appendChild(lead.block);
      fig.insertAdjacentHTML(
        'beforeend',
        '<div class="fig-actions"><div class="cases" role="group" aria-label="사례"></div>' +
          `<button type="button" data-act="${ACT.pause}" hidden>일시 정지</button>${open}</div>`,
      );
      hero.appendChild(fig);
    } else {
      const fig = figure(doc, caption, [lead.block]);
      fig.insertAdjacentHTML(
        'beforeend',
        `<div class="fig-actions"><button type="button" data-act="${ACT.source}" aria-expanded="false">원문 보기</button>${open}</div>`,
      );
      hero.appendChild(fig);
    }
  }
  // 구역 이름과 캡션 제목은 지운다. 틀로 옮긴 블록은 남긴다
  if (first) for (const el of [first.head, ...first.body]) if (!el.closest('figure')) el.remove();
  return hero;
}

/** 무엇을 그릴 수 있나: 제목(h3)과 블록의 짝을 FIG 칸으로. 칸을 누르면 플레이그라운드로 간다. 칸 수를 돌려준다 */
function makeGallery(section: Section | undefined, doc: Document, start: number): number {
  const items = figuresOf(section);
  if (items.length === 0) return 0;
  const gallery = doc.createElement('div');
  gallery.className = 'gallery';
  items[0]?.heading.before(gallery);
  items.forEach(({ name, heading, block }, i) => {
    const lines = lineCount(sourceOf(block));
    const card = figure(
      doc,
      `<span><b>FIG. ${num(start + i)}</b> · ${esc(name)}</span>\n` +
        `<button type="button" data-act="${ACT.open}" aria-label="${esc(name)} 예시를 플레이그라운드에서 고쳐 보기">원문 ${lines}줄 →</button>`,
      [block],
    );
    card.classList.add('card');
    card.setAttribute('data-act', ACT.open);
    gallery.appendChild(card);
    heading.remove();
  });
  return items.length;
}

/** 쓰는 곳: 문구 뒤에 README 지원 표의 대상과 조건, 그리고 설치 안내로 가는 링크 */
function makeUses(section: Section | undefined, readme: Element, options: LandingOptions): void {
  if (!section) return;
  const rows = supportRows(readme);
  const strip = rows.length
    ? `<dl class="uses">${rows.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`).join('')}</dl>`
    : '';
  const last = section.body.at(-1) ?? section.head;
  insertAfter(last, `${strip}<p class="more"><a href="${esc(options.install)}">설치와 조건 자세히 →</a></p>`);
}

/** 끝: 구역 이름은 숨기고, 첫 문단을 큰 문장으로, 단추를 다시, README 전체로 가는 링크 */
function makeClosing(section: Section | undefined, doc: Document, options: LandingOptions): void {
  if (!section) return;
  const closing = doc.createElement('div');
  closing.className = 'closing';
  const first = section.body.find((el) => el.tagName === 'P');
  closing.innerHTML =
    `${first ? `<p class="big">${first.innerHTML}</p>` : ''}${ctaHtml(options.install)}` +
    `<p class="after"><a class="readme" href="${esc(options.readme)}">README 전체 보기 ↗</a></p>`;
  section.head.before(closing);
  for (const el of [section.head, ...section.body]) el.remove();
}

/** copyHtml: 문구에 판의 그림을 채워 그린 것. readmeHtml: 태그 README 앞부분을 그린 것(사실만 읽는다) */
export function landing(copyHtml: string, readmeHtml: string, options: LandingOptions): string {
  const window = new Window();
  try {
    const doc = window.document as unknown as Document;
    const root = doc.createElement('div');
    root.innerHTML = copyHtml;
    if (!root.querySelector(':scope > h1')) return copyHtml;
    const readme = doc.createElement('div');
    readme.innerHTML = readmeHtml;
    const sections = sectionsOf(root);
    const hero = makeHero(root, readme, doc, options, sections.get(SECTIONS.hero));
    const cards = makeGallery(sections.get(SECTIONS.gallery), doc, 2);
    pairBeforeAfter(root, doc, 2 + cards);
    makeUses(sections.get(SECTIONS.uses), readme, options);
    makeClosing(sections.get(SECTIONS.end), doc, options);
    markPoints(root);
    root.insertBefore(hero, root.firstChild);
    return root.innerHTML;
  } finally {
    void window.happyDOM.close();
  }
}

/** 소개 쪽이 보일 때의 모양. 소개 쪽이 보이는 동안은 위 막대와 바닥도 같은 종이와 잉크를 쓴다 */
export const LANDING_CSS = `
:root {
  --paper: #f5f3ee; --ink: #16181c; --dim: #5c626b; --rule: #d7d2c7; --sheet: #eceae3;
  --grid: rgba(22, 24, 28, 0.05); --warm: #c2531c; --on-warm: #fff;
  --serif: 'Noto Serif KR', 'AppleMyungjo', 'Batang', serif;
  --mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
}
:root[data-theme='dark'] {
  --paper: #0b0c0e; --ink: #ebe8e1; --dim: #8b9099; --rule: #272a30; --sheet: #121418;
  --grid: rgba(255, 255, 255, 0.035); --warm: #ec8a5c; --on-warm: #14110f;
}
:root:has(#intro:not([hidden])) {
  --bg: var(--paper); --fg: var(--ink); --muted: var(--dim); --line: var(--rule); --soft: var(--sheet); --accent: var(--warm);
}
#intro {
  background-color: var(--paper);
  background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
  background-size: 40px 40px;
}
#intro > main.landing { margin: 0 auto; max-width: 1200px; padding: 36px 28px 96px; word-break: keep-all; overflow-wrap: break-word; }
.landing .hero {
  display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 28px 56px; align-items: center;
  padding: 8px 0 40px; border-bottom: 1px solid var(--rule);
}
.landing .specs { grid-column: 1 / -1; display: flex; flex-wrap: wrap; margin: 0 0 12px; border: 1px solid var(--rule); justify-self: start; }
.landing .specs > div { padding: 9px 16px; border-right: 1px solid var(--rule); }
.landing .specs > div:last-child { border-right: 0; }
.landing .specs dt { font: 500 11px/1.4 var(--mono); letter-spacing: 0.08em; color: var(--dim); }
.landing .specs dd { margin: 3px 0 0; font: 500 13px/1.4 var(--mono); color: var(--ink); }
.landing .hero .name { font: 500 12px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--warm); margin: 0 0 14px; }
.landing .hero h1 { font: 400 clamp(30px, 3.9vw, 48px)/1.18 var(--serif); letter-spacing: -0.01em; margin: 0 0 26px; border: 0; }
.landing .hero h1 .lead { display: block; color: var(--dim); font-size: 0.62em; margin-bottom: 6px; }
.landing .hero .note { display: flex; gap: 12px; align-items: center; font: 12.5px/1.6 var(--mono); color: var(--dim); margin: 22px 0 0; }
.landing .hero .note::before { content: ''; width: 36px; border-top: 1px solid var(--rule); }
.landing .cta { display: flex; flex-wrap: wrap; gap: 10px; }
.landing .cta a {
  display: inline-flex; align-items: center; min-height: 44px; box-sizing: border-box; padding: 0 18px;
  border: 1px solid var(--rule); color: var(--ink); text-decoration: none; font: 500 13px var(--mono); letter-spacing: 0.04em;
}
.landing .cta a:hover { border-color: var(--dim); }
.landing .cta a:first-child { background: var(--warm); border-color: var(--warm); color: var(--on-warm); }
.landing .fig { position: relative; margin: 0; border: 1px solid var(--rule); background: var(--paper); }
.landing .fig::before, .landing .fig::after { content: '+'; position: absolute; font: 16px/1 var(--mono); color: var(--dim); }
.landing .fig::before { top: -9px; left: -6px; }
.landing .fig::after { bottom: -9px; right: -6px; }
.landing .fig > figcaption {
  display: flex; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--rule);
  font: 500 11px/1.4 var(--mono); letter-spacing: 0.08em; color: var(--dim);
}
.landing .fig > figcaption b { color: var(--warm); font-weight: 500; }
.landing .fig-body { padding: 18px; }
.landing .fig-body > p:first-child { margin-top: 0; }
/* 가이드의 .doc .mdv-block 은 align-items: start 라, 그대로 두면 그림이 제 크기로 틀을 넘는다 */
.doc.landing .fig .mdv-block { display: flex; flex-direction: column; align-items: stretch; gap: 14px; margin: 0; }
.doc.landing .hero .fig .mdv-block { flex-direction: column-reverse; }
/* 첫 그림은 그림만 크게. 원문은 원문 보기를 눌렀을 때만 (app 이 show-source 를 붙인다).
   가이드 style.css 가 원문을 display: block !important 로 두므로 더 구체적인 !important 로 덮는다 */
.doc.landing .hero .fig:not(.show-source) .mdv-block .mdv-source { display: none !important; }
/* 원문을 펼치면 틀이 길어진다. 가운데 맞춤이면 왼쪽 글이 따라 내려가 화면 밖으로 나간다 */
.landing .hero:has(.fig.show-source) { align-items: start; }
/* 타이핑 틀: 글은 위, 편집기와 미리보기는 아래 전체 폭. 틀 높이를 고정해 사례마다, 치는 동안 그림 크기가 달라도
   페이지가 들썩이지 않게 한다. 그림이 칸보다 크면 app 이 칸에 맞춰 줄인다 */
.landing .hero:has(.fig.typing) { grid-template-columns: minmax(0, 1fr); }
.landing .fig.typing .fig-body { padding: 0; }
.landing .fig.typing .stage { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); height: 420px; }
.landing .fig.typing .editor { position: relative; border-right: 1px solid var(--rule); background: var(--sheet); }
.doc.landing .fig.typing .editor pre {
  position: absolute; inset: 0; margin: 0; padding: 18px; overflow: auto; border: 0; border-radius: 0; background: none;
  font: 13px/1.7 var(--mono); color: var(--ink); white-space: pre;
}
.doc.landing .fig.typing .editor code { font: inherit; background: none; padding: 0; }
.landing .fig.typing .preview {
  grid-area: 1 / 2; padding: 18px; min-width: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: center;
}
.landing .fig.typing .preview > .fit { width: 100%; transform-origin: top center; }
/* 미리보기와 같은 칸에 겹쳐 오른쪽 위에. display 를 정하면 hidden 이 먹지 않는다.
   줄인 그림(transform)은 위로 올라와 그려지므로 꼬리표를 그 위에 둔다 */
.landing .fig.typing .fig-tag {
  grid-area: 1 / 2; align-self: start; justify-self: end; margin: 8px 10px; padding: 2px 8px; position: relative; z-index: 1;
  font: 11px/1.5 var(--mono); color: var(--dim); background: var(--paper); border: 1px solid var(--rule);
}
.landing .caret {
  display: inline-block; width: 2px; height: 1.15em; margin: 0 -1px; vertical-align: text-bottom;
  background: var(--warm); animation: mdv-caret 1s steps(1) infinite;
}
@keyframes mdv-caret { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .landing .caret { animation: none; }
}
.landing .fig-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; padding: 10px 14px; border-top: 1px solid var(--rule); }
.landing .fig-actions .cases { display: flex; flex-wrap: wrap; gap: 6px; margin-right: auto; }
.landing .fig-actions .cases button { min-height: 0; padding: 4px 10px; font-size: 12px; color: var(--dim); }
.landing .fig-actions .cases button[aria-pressed="true"] { color: var(--ink); border-color: var(--warm); }
.landing .fig button {
  font: 500 12px/1 var(--mono); letter-spacing: 0.04em; color: var(--ink); background: none; cursor: pointer;
  border: 1px solid var(--rule); padding: 0 14px; min-height: 34px;
}
.landing .fig button:hover { border-color: var(--dim); }
.landing .fig > figcaption button { border: 0; padding: 0; min-height: 0; font-size: 11px; color: var(--dim); }
.landing .fig > figcaption button:hover { color: var(--warm); }
.landing .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 28px; margin: 24px 0 8px; }
.doc.landing .gallery .mdv-block .mdv-source { display: none !important; }
.landing .card { display: flex; flex-direction: column; cursor: pointer; }
.landing .card:hover { border-color: var(--dim); }
.landing .card .fig-body { flex: 1; display: flex; align-items: center; }
.landing .card .fig-body > .mdv-block { width: 100%; }
.landing .hero .sub { font-size: 16.5px; line-height: 1.75; color: var(--dim); margin: 0 0 28px; max-width: 34em; }
.landing .uses { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin: 22px 0 0; border-top: 1px solid var(--rule); }
.landing .uses > div { padding: 14px 18px 14px 0; border-bottom: 1px solid var(--rule); }
.landing .uses dt { font-weight: 600; font-size: 16px; color: var(--ink); }
.landing .uses dd { margin: 4px 0 0; font: 12.5px/1.6 var(--mono); color: var(--dim); }
.landing p.more a, .landing .closing a.readme { font: 500 13px var(--mono); letter-spacing: 0.04em; color: var(--warm); text-decoration: none; }
.landing .closing { margin: 96px 0 0; padding: 56px 0 0; border-top: 1px solid var(--rule); }
.landing .closing .big { font: 400 clamp(28px, 3.4vw, 42px)/1.25 var(--serif); margin: 0 0 26px; }
.landing .closing .after { margin: 22px 0 0; }
.doc.landing .fig .mdv-block .mdv-view { border: 0; }
.landing h2 { font: 400 34px/1.2 var(--serif); border: 0; border-top: 1px solid var(--rule); padding: 28px 0 0; margin: 64px 0 18px; }
.landing .hero + h2 { border-top: 0; }
.landing h3 { font: 500 20px/1.35 var(--serif); margin: 36px 0 12px; }
.landing .ba { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 18px; align-items: start; margin: 18px 0 8px; }
.landing .ba .arrow { align-self: center; font: 24px var(--mono); color: var(--warm); }
.landing ul.points {
  list-style: none; padding: 0; margin: 18px 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  border-top: 1px solid var(--rule);
}
.landing ul.points li { padding: 16px 22px 18px 0; border-bottom: 1px solid var(--rule); color: var(--dim); }
.landing ul.points li strong { display: block; margin-bottom: 6px; color: var(--ink); font-size: 16px; }
.landing table { width: 100%; border-collapse: collapse; }
.landing th, .landing td { border: 0; border-bottom: 1px solid var(--rule); padding: 10px 14px 10px 0; background: none; }
.landing th { font: 500 11px/1.4 var(--mono); letter-spacing: 0.08em; color: var(--dim); }
@media (max-width: 900px) {
  .landing .hero { grid-template-columns: minmax(0, 1fr); }
  .landing .ba { grid-template-columns: minmax(0, 1fr); }
  .landing .ba .arrow { justify-self: center; transform: rotate(90deg); }
  .landing table { display: block; overflow-x: auto; }
  .landing .gallery { grid-template-columns: minmax(0, 1fr); }
  .landing .specs { flex-direction: column; justify-self: stretch; }
  .landing .specs > div { border-right: 0; border-bottom: 1px solid var(--rule); }
  .landing .specs > div:last-child { border-bottom: 0; }
  .landing .fig.typing .stage { grid-template-columns: minmax(0, 1fr); }
  .landing .fig.typing .stage { height: auto; }
  .landing .fig.typing .editor { height: 14em; border-right: 0; border-bottom: 1px solid var(--rule); }
  .landing .fig.typing .preview { height: 300px; }
  .landing .fig.typing .preview, .landing .fig.typing .fig-tag { grid-area: 2 / 1; }
}
`;
