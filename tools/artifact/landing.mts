/**
 * 소개 쪽의 모양. README 앞부분을 그린 HTML 을 편집 디자인풍(격자 바탕, 큰 세리프 제목, FIG 틀, 강조 한 색)의
 * 첫 화면과 본문으로 다시 짠다. 글은 README 그대로 두고 자리만 옮긴다.
 * 찾는 모양이 없으면 그 부분은 평범한 문서로 둔다. README 가 바뀌어도 빌드를 멈추지 않는다.
 */
import { Window } from 'happy-dom';

export interface LandingOptions {
  /** 라벨 띠의 판 */
  tag: string;
  /** 설치 방법 단추가 갈 곳 (사용 가이드의 설치 제목) */
  install: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 라벨 띠에 올릴 만큼 짧은 굵은 글 */
const SHORT = 10;

/** 맨 앞(빈 글 제외)이 굵은 글이고 그 뒤에 설명이 있는 항목 */
function leadingStrong(li: Element): Element | null {
  const first = [...li.childNodes].find((n) => n.nodeType !== 3 || (n.textContent ?? '').trim() !== '');
  if (!first || first.nodeType !== 1 || (first as Element).tagName !== 'STRONG') return null;
  return words(li).length > words(first as Element).length ? (first as Element) : null;
}
const isPoints = (ul: Element): boolean =>
  ul.children.length > 0 && [...ul.children].every((li) => li.tagName === 'LI' && leadingStrong(li));

/** 앞쪽에서 가장 가까운 제목 */
function headingBefore(el: Element): string {
  for (let at = el.previousElementSibling; at; at = at.previousElementSibling) {
    if (/^H[23]$/.test(at.tagName)) return words(at);
  }
  return '';
}

/** FIG 틀. 캡션 왼쪽은 번호(강조색), 오른쪽은 이름 */
function figure(doc: Document, number: string, name: string, items: Element[]): Element {
  const fig = doc.createElement('figure');
  fig.className = 'fig';
  fig.innerHTML = `<figcaption><span>${number}</span>\n<span>${esc(name)}</span></figcaption><div class="fig-body"></div>`;
  const body = fig.querySelector('.fig-body') as Element;
  for (const item of items) body.appendChild(item);
  return fig;
}

/** **전**: … 과 **후**: … 가 각자 예시 하나를 거느린 짝을 FIG nA, nB 로 나란히 */
function pairBeforeAfter(root: Element, doc: Document): void {
  const marked = (el: Element | null, word: string): boolean =>
    el?.tagName === 'P' && el.firstElementChild?.tagName === 'STRONG' && words(el.firstElementChild) === word;
  const example = (el: Element | null): boolean =>
    !!el && (el.tagName === 'PRE' || el.classList.contains('mdv-block'));
  let n = 2;
  for (const before of [...root.querySelectorAll(':scope > p')]) {
    const a = before.nextElementSibling;
    const after = a?.nextElementSibling ?? null;
    const b = after?.nextElementSibling ?? null;
    if (!marked(before, '전') || !example(a) || !marked(after, '후') || !example(b)) continue;
    const name = headingBefore(before);
    const pair = doc.createElement('div');
    pair.className = 'ba';
    root.insertBefore(pair, before);
    const num = String(n++).padStart(2, '0');
    pair.appendChild(figure(doc, `<b>FIG. ${num}A</b> · 전`, name, [before, a as Element]));
    pair.insertAdjacentHTML('beforeend', '<div class="arrow" aria-hidden="true">→</div>');
    pair.appendChild(figure(doc, `<b>FIG. ${num}B</b> · 후`, name, [after as Element, b as Element]));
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

/** 라벨 띠: 그리는 것(짧은 굵은 글 목록), 쓰는 곳(지원 표의 첫 칸), 판 */
function specs(root: Element, tag: string): string {
  const rows: [string, string][] = [];
  const draws = [...root.querySelectorAll('ul')].find(
    (ul) => isPoints(ul) && [...ul.children].every((li) => words(leadingStrong(li)).length <= SHORT),
  );
  if (draws) rows.push(['그리는 것', [...draws.children].map((li) => words(leadingStrong(li))).join(' · ')]);
  const support = [...root.querySelectorAll('h2')].find((h) => words(h).includes('지원'));
  let table: Element | null = support?.nextElementSibling ?? null;
  while (table && table.tagName !== 'TABLE' && table.tagName !== 'H2') table = table.nextElementSibling;
  if (table?.tagName === 'TABLE') {
    const used = [...table.querySelectorAll('tbody tr')].map((tr) => words(tr.firstElementChild));
    if (used.length > 0) rows.push(['쓰는 곳', used.join(' · ')]);
  }
  rows.push(['판', tag]);
  return `<dl class="specs">${rows.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`).join('')}</dl>`;
}

/** 첫 화면: 라벨 띠, 이름, 큰 제목(한 줄 설명), 단추, 알림, 그리고 첫 예시 블록을 FIG. 01 로 */
function makeHero(root: Element, doc: Document, options: LandingOptions): Element | null {
  const h1 = root.querySelector(':scope > h1');
  if (!h1) return null;
  const hero = doc.createElement('div');
  hero.className = 'hero';
  hero.innerHTML = specs(root, options.tag);
  const text = doc.createElement('div');
  text.className = 'hero-text';
  hero.appendChild(text);

  const name = words(h1);
  const tagline = h1.nextElementSibling?.tagName === 'P' ? h1.nextElementSibling : null;
  if (tagline) {
    const line = words(tagline);
    const comma = line.indexOf(',');
    h1.innerHTML =
      comma > 0 && comma < line.length - 1
        ? `<span class="lead">${esc(line.slice(0, comma + 1))}</span> ${esc(line.slice(comma + 1).trim())}`
        : esc(line);
    tagline.remove();
    text.insertAdjacentHTML('beforeend', `<p class="name">${esc(name)}</p>`);
  }
  text.appendChild(h1);
  text.insertAdjacentHTML(
    'beforeend',
    '<div class="cta" role="navigation" aria-label="바로 가기"><a href="#playground">바로 써 보기</a>' +
      `<a href="#syntax">문법 가이드</a><a href="${esc(options.install)}">설치 방법</a></div>`,
  );
  // 이름과 첫 제목 사이의 인용은 알림 한 줄로
  for (let at = root.firstElementChild; at && at.tagName !== 'H2';) {
    const next = at.nextElementSibling;
    if (at.tagName === 'BLOCKQUOTE') {
      text.insertAdjacentHTML('beforeend', `<p class="note">${esc(words(at))}</p>`);
      at.remove();
    }
    at = next;
  }

  const block = [...root.querySelectorAll('.mdv-block')].find((b) => !b.closest('figure'));
  if (block) {
    const title = /^title:\s*(.+)$/m.exec(block.getAttribute('data-mdv-source') ?? '')?.[1]?.trim() ?? '';
    hero.appendChild(figure(doc, '<b>FIG. 01</b>', title, [block]));
  }
  return hero;
}

export function landing(html: string, options: LandingOptions): string {
  const window = new Window();
  try {
    const doc = window.document as unknown as Document;
    const root = doc.createElement('div');
    root.innerHTML = html;
    pairBeforeAfter(root, doc);
    const hero = makeHero(root, doc, options);
    markPoints(root);
    if (hero) root.insertBefore(hero, root.firstChild);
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
  display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 28px 56px; align-items: center;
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
  .landing .specs { flex-direction: column; justify-self: stretch; }
  .landing .specs > div { border-right: 0; border-bottom: 1px solid var(--rule); }
  .landing .specs > div:last-child { border-bottom: 0; }
}
`;
