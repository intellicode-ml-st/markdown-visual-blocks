/**
 * artifact 페이지 합치기. 가이드 두 쪽(문법, 사용)과 플레이그라운드를 HTML 한 파일로 묶는다.
 *
 * Claude artifact 는 HTML 한 장을 샌드박스 안에서 연다. 그래서 저장소의 세 쪽과 달리
 * - 쪽 사이 이동은 파일 링크가 아니라 같은 페이지 안의 이름(#playground, #syntax, #usage)으로 하고,
 * - 두 가이드가 똑같이 h-1, h-2 … 로 매긴 제목 id 에 쪽 이름을 붙여 겹치지 않게 하고,
 * - 화면 모드는 뷰어가 정한 data-theme 을 따른다(정하지 않았으면 시스템 설정).
 * 맨 앞 12줄 안에 판과 지문을 적어, 올라간 페이지의 처음 몇 줄만 읽고도 새로 올릴지 정할 수 있게 한다.
 */
import { createHash } from 'node:crypto';
import { inlineScript } from '../guide/inline-script.mts';
import { IDS, PAGES, REPO_URL, type PageName } from './ids.mts';
import { absoluteLinks, type HeroCase } from './intro.mts';
import { LANDING_CSS, landing } from './landing.mts';

export interface Heading {
  level: number;
  text: string;
  id: string;
}
/** 가이드 한 쪽을 그린 결과 (tools/guide/render.ts 의 renderGuide 와 같은 꼴) */
export interface GuidePart {
  body: string;
  headings: Heading[];
}
export interface Example {
  label: string;
  source: string;
}
export interface PageParts {
  /** 판 번호 태그 (예: 0.1.0-rc.1) */
  tag: string;
  /** 스크립트 맨 앞에 둘, 판이 든 고지 한 줄 (own-notice 의 sourceBanner) */
  banner: string;
  /** 가이드의 style.css */
  style: string;
  /** 소개 전용 문구(tools/artifact/intro.md)에 판의 그림을 채워 그린 것 (intro.mts 의 introMarkdown) */
  intro: GuidePart;
  /** 태그 README 의 앞부분을 그린 것 (intro.mts 의 introSource). 소개 쪽은 여기서 사실(그리는 것, 쓰는 곳, 알림)만 읽는다 */
  readme: GuidePart;
  syntax: GuidePart;
  usage: GuidePart;
  /** 플레이그라운드의 예제 목록 */
  examples: Example[];
  /** 소개 첫 그림의 사례 (intro.mts 의 introMarkdown 이 판의 엔진으로 검사한 것). 하나라도 있으면 재생한다 */
  heroCases: HeroCase[];
  /** 판이 들지 않은 나머지 스크립트: GPL 전문 주석, 묶은 코드, 외부 코드 고지 */
  script: string;
  /** 바닥에 보일 라이선스 전문 */
  licenseText: string;
  /** 바닥에 보일 외부 코드 고지 */
  noticeText: string;
}

/** 창 제목이자 artifact 제목. 사용자가 저장소 이름으로 정했다. 서버가 artifact 제목에 맞춰 이 요소를 고쳐 쓰므로 같게 둔다 */
const TITLE = 'markdown-visual-blocks';
/** 위 막대에 보이는 이름. 가이드 본문이 쓰는 이름 */
const BRAND = 'MD 비주얼 블록';
const SEARCH =
  'MD 비주얼 블록의 소개, 문법 가이드, 사용 가이드, 플레이그라운드를 한 페이지에 모은 문서입니다. ' +
  '왼쪽에 블록 문법을 적으면 오른쪽에 그림이 바로 그려지고, 예제를 불러와 고치거나 변환한 HTML 을 복사할 수 있습니다. ' +
  'Markdown 코드 블록으로 상자, 표, 흐름 그림을 그리는 도구의 설명서이자 연습장입니다.';
const PAGE_TITLES: Record<PageName, string> = {
  intro: '소개',
  playground: '플레이그라운드',
  syntax: '문법 가이드',
  usage: '사용 가이드',
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 문법 가이드의 예제를 플레이그라운드의 예제 목록으로 쓴다 (tools/guide/build.mjs 와 같은 규칙) */
export function examplesOf(markdown: string): Example[] {
  const lines = markdown.split('\n');
  const found: { heading: string; label: string; source: string }[] = [];
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const h = /^#{2,3}\s+(.*)$/.exec(lines[i] ?? '');
    if (h) heading = h[1] ?? '';
    if (!/^```mdv\s*$/.test(lines[i] ?? '')) continue;
    const end = lines.indexOf('```', i + 1);
    const source = lines.slice(i + 1, end).join('\n');
    const nth = found.filter((f) => f.heading === heading).length;
    found.push({ heading, label: nth ? `${heading} (${nth + 1})` : heading, source });
    i = end;
  }
  return found.map(({ label, source }) => ({ label, source }));
}

/** 제목 id 와 그것을 가리키는 쪽 안 링크에 쪽 이름을 붙인다 */
export function prefixIds(part: GuidePart, page: Exclude<PageName, 'playground'>): GuidePart {
  return {
    body: part.body
      .replace(/ id="(h-\d+)"/g, ` id="${page}-$1"`)
      .replace(/href="#(h-\d+)"/g, `href="#${page}-$1"`),
    headings: part.headings.map((h) => ({ ...h, id: `${page}-${h.id}` })),
  };
}

/** 다른 쪽 파일 링크를 같은 페이지 안의 이름으로 바꾼다. 플레이그라운드 링크의 앵커(#src= 등)는 버린다 */
export function rewritePageLinks(html: string): string {
  return html.replace(
    /href="(playground|syntax|usage)\.html(?:#([^"]*))?"/g,
    (_, page: string, anchor?: string) =>
      page === 'playground' || !anchor ? `href="#${page}"` : `href="#${page}-${anchor}"`,
  );
}

/** 머리의 화면 모드. 뷰어가 data-theme 을 정하지 않았을 때만 시스템 설정으로 채운다 */
export const THEME_SCRIPT =
  "(function(){try{var r=document.documentElement;if(!r.dataset.theme){r.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}}catch(e){}})()";

/** 소개 쪽의 글꼴. 페이지 밖에서 불러오는 것은 이것뿐이다(artifact 가 허락하는 곳). 못 불러오면 시스템 글꼴 */
const FONTS = [
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Noto+Serif+KR:wght@400;500&display=swap">',
].join('\n');

/** 이 페이지만의 모양. 가이드의 style.css 위에 덮는다 */
const PAGE_CSS = `
[hidden] { display: none !important; }
:root { --top: 48px; }
/* 가이드 모양은 가리는 것이 없다고 보고 16px 만 둔다. 위 막대가 생겼으니 제목이 그 밑에 숨지 않게 막대만큼 더 둔다 */
html { scroll-padding-top: calc(var(--top) + 16px); }
header.top {
  position: sticky; top: 0; z-index: 10; height: var(--top); box-sizing: border-box;
  display: flex; align-items: center; gap: 14px; padding: 0 14px;
  background: var(--soft); border-bottom: 1px solid var(--line);
}
header.top .brand { padding: 0; white-space: nowrap; flex: none; }
/* flex 항목은 내용 너비 밑으로 줄지 않는다. min-width: 0 이어야 좁은 화면에서 이 줄만 옆으로 밀린다 */
header.top .tabs { display: flex; gap: 6px; overflow-x: auto; min-width: 0; }
header.top .tab {
  color: var(--fg); text-decoration: none; font-size: 14px; white-space: nowrap;
  padding: 6px 12px; border: 1px solid var(--line); border-radius: 6px; min-height: 20px;
}
header.top .tab[aria-current='page'] { background: var(--accent); border-color: var(--accent); color: #fff; }
:is(#syntax, #usage) { display: grid; grid-template-columns: 250px minmax(0, 1fr); }
:is(#syntax, #usage) > nav.toc {
  position: sticky; top: var(--top); width: auto; height: calc(100vh - var(--top)); box-sizing: border-box;
}
:is(#syntax, #usage) > main { margin-left: 0; }
#playground { display: flex; flex-direction: column; height: calc(100vh - var(--top)); }
#playground .pg-panes { flex: 1; min-height: 360px; }
#pg-result { border-top: 1px solid var(--line); padding: 8px 14px 12px; }
#pg-result .pg-result-bar { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; font-size: 13px; }
#pg-result button { font: inherit; font-size: 13px; cursor: pointer; }
#pg-result-text {
  width: 100%; box-sizing: border-box; height: 160px; resize: vertical;
  background: var(--soft); color: var(--fg); border: 1px solid var(--line); border-radius: 6px;
  font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.mdv-source .try { opacity: 1; font: inherit; font-size: 12px; color: var(--fg); cursor: pointer; }
/* 가이드는 단추를 마우스를 올릴 때만 보여 원문 위에 겹쳐도 됐다. 여기서는 늘 보이므로 원문 위에 자리를 둔다 */
.mdv-source:has(> .try) > pre { padding-top: 34px; }
footer.site { border-top: 1px solid var(--line); padding: 16px 20px 40px; color: var(--muted); font-size: 13px; }
footer.site a { color: var(--accent); overflow-wrap: anywhere; }
footer.site pre { white-space: pre-wrap; max-height: 320px; overflow: auto; background: var(--soft); padding: 10px; }
@media (max-width: 900px) {
  :is(#syntax, #usage) { display: block; }
  :is(#syntax, #usage) > nav.toc { position: static; height: auto; }
  #playground { height: auto; }
}
`;

function guideSection(page: 'syntax' | 'usage', part: GuidePart): string {
  const { body, headings } = prefixIds(part, page);
  const toc = headings
    .filter((h) => h.level === 2 || h.level === 3)
    .map((h) => `<a class="l${h.level}" href="#${h.id}">${esc(h.text)}</a>`)
    .join('');
  return `<section id="${page}" hidden>
<nav class="toc" aria-label="${PAGE_TITLES[page]} 목차">${toc}</nav>
<main class="doc">${rewritePageLinks(body)}</main>
</section>`;
}

/** 소개 쪽. 소개 전용 문구와 판의 그림을 랜딩 페이지로 (landing.mts). README 에서는 사실만 읽는다 */
function introSection(parts: PageParts): string {
  const body = absoluteLinks(prefixIds(parts.intro, 'intro').body, parts.tag);
  const install = prefixIds(parts.usage, 'usage').headings.find((h) => h.text.includes('설치'));
  return `<section id="intro">
<main class="doc landing">${landing(body, parts.readme.body, {
    tag: parts.tag,
    install: `#${install?.id ?? 'usage'}`,
    readme: `${REPO_URL}/blob/${parts.tag}/README.md`,
    typing: parts.heroCases.length > 0,
  })}</main>
</section>`;
}

/** mark: 머리에 적을 판과 지문. 지문을 잴 때는 빈 글로 그린다 */
function render(parts: PageParts, mark: string): string {
  const source = `${REPO_URL}/tree/${parts.tag}`;
  const tabs = PAGES.map((page) => `<a class="tab" href="#${page}">${PAGE_TITLES[page]}</a>`).join('');
  const examples = JSON.stringify(parts.examples).replace(/</g, '\\u003c');
  const heroCases = JSON.stringify(parts.heroCases).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<meta name="claude:search" content="${esc(SEARCH)}">
<meta name="mdv-artifact" content="${esc(mark)}">
${FONTS}
<style>${parts.style}${PAGE_CSS}${LANDING_CSS}</style>
<script>${THEME_SCRIPT}</script>
</head>
<body>
<header class="top"><div class="brand">${BRAND}</div><div class="tabs">${tabs}</div></header>
${introSection(parts)}
<section id="playground" hidden>
<div class="pg-bar">
<select id="${IDS.picker}" aria-label="예제"><option value="">예제 불러오기…</option></select>
<button id="${IDS.copy}" type="button">내용 복사</button>
<button id="${IDS.convert}" type="button">HTML로 변환</button>
<span id="${IDS.status}" role="status"></span>
</div>
<div class="pg-panes">
<textarea id="${IDS.input}" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="블록 내용"></textarea>
<div id="${IDS.output}" class="pg-out"></div>
</div>
<div id="${IDS.result}" hidden>
<div class="pg-result-bar"><span>변환한 HTML</span><button id="${IDS.resultCopy}" type="button">복사</button></div>
<textarea id="${IDS.resultText}" readonly spellcheck="false" aria-label="변환한 HTML"></textarea>
</div>
</section>
${guideSection('syntax', parts.syntax)}
${guideSection('usage', parts.usage)}
<footer class="site">
<p>이 판의 소스: <a href="${source}">${source}</a> · 라이선스: GPL-3.0-only</p>
<details><summary>라이선스 전문 (GPL-3.0-only)</summary><pre>${esc(parts.licenseText)}</pre></details>
<details><summary>함께 묶은 외부 코드의 고지</summary><pre>${esc(parts.noticeText)}</pre></details>
</footer>
<script type="application/json" id="${IDS.examples}">${examples}</script>
<script type="application/json" id="${IDS.heroCases}">${heroCases}</script>
<script>${inlineScript(`${parts.banner}\n${parts.script}`)}</script>
</body>
</html>
`;
}

/** 판 표시(태그, 맨 앞 고지 한 줄)를 비운 페이지의 지문. 엔진, 가이드, 고지가 그대로인 판끼리는 같다 */
export function pageFingerprint(parts: PageParts): string {
  const page = render({ ...parts, tag: '', banner: '' }, '');
  return `sha256:${createHash('sha256').update(page).digest('hex')}`;
}

export function composePage(parts: PageParts): string {
  return render(parts, `${parts.tag} ${pageFingerprint(parts)}`);
}
