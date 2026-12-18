/**
 * 페이지 전체의 모양. 판의 가이드 style.css 위에 소개 쪽 디자인(종이와 잉크, 격자 바탕, 명조 제목, 고정폭 라벨,
 * 각진 단추, 강조 한 색)을 위 막대, 플레이그라운드, 문법·사용 가이드, 바닥에 입힌다. 소개 쪽만의 틀은 landing.mts.
 * 저장소의 가이드(tools/guide/style.css)도 같은 디자인이다(#43). 그 style.css 가 없는 옛 판을 그리는 동안은 이 파일이
 * 덮어 맞추고, 두 곳의 색과 글꼴 값이 같은지는 style-sync.test.ts 가 지킨다. 새 style.css 를 가진 판이 나오면 줄인다.
 *
 * 가이드 예제의 그림(.mdv-view) 안은 건드리지 않는다. 엔진이 잰 크기로 자리를 잡았으므로 글꼴이 바뀌면 칸을 넘는다.
 * 그래서 제목과 표는 본문 바로 아래 것만, 코드와 원문은 그림 밖 것만 고른다.
 */
export const THEME_CSS = `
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
/* 가이드 style.css 의 색 이름을 종이와 잉크로. 가이드의 :root[data-theme='dark'] 와 같은 무게라 뒤에 오는 이쪽이 이긴다 */
:root, :root[data-theme] {
  --bg: var(--paper); --fg: var(--ink); --muted: var(--dim); --line: var(--rule); --soft: var(--sheet); --accent: var(--warm);
}
body {
  background-color: var(--paper);
  background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
  background-size: 40px 40px;
}
header.top { background: var(--paper); }
header.top .brand { font: 500 16px/1 var(--serif); letter-spacing: -0.01em; }
header.top .tab {
  border-radius: 0; border-color: var(--rule); color: var(--ink);
  font: 500 12.5px/1.6 var(--mono); letter-spacing: 0.04em;
}
header.top .tab:hover { border-color: var(--dim); }
header.top .tab[aria-current='page'] { background: var(--warm); border-color: var(--warm); color: var(--on-warm); }

:is(#syntax, #usage) > nav.toc { background: var(--paper); word-break: keep-all; }
:is(#syntax, #usage) > nav.toc a { border-radius: 0; padding: 4px 8px; color: var(--ink); font: 12.5px/1.5 var(--mono); }
:is(#syntax, #usage) > nav.toc a.l3 { padding-left: 22px; color: var(--dim); font-size: 12px; }
:is(#syntax, #usage) > nav.toc a:hover { background: none; color: var(--warm); }
:is(#syntax, #usage) .doc { word-break: keep-all; overflow-wrap: break-word; }
:is(#syntax, #usage) .doc > h1 { font: 400 clamp(30px, 3.4vw, 40px)/1.2 var(--serif); letter-spacing: -0.01em; margin: 8px 0 14px; }
:is(#syntax, #usage) .doc > h2 {
  font: 400 26px/1.3 var(--serif); border: 0; border-top: 1px solid var(--rule); border-bottom: 0;
  padding: 24px 0 0; margin: 56px 0 14px;
}
:is(#syntax, #usage) .doc > h3 { font: 500 18px/1.4 var(--serif); margin: 32px 0 10px; }
:is(#syntax, #usage) .doc code:not(.mdv-view *) { border-radius: 0; font-family: var(--mono); }
:is(#syntax, #usage) .doc pre:not(.mdv-view *) { border-radius: 0; }
:is(#syntax, #usage) .doc > blockquote { border-radius: 0; border-left: 2px solid var(--warm); }
:is(#syntax, #usage) .doc > table :is(th, td) {
  border: 0; border-bottom: 1px solid var(--rule); padding: 9px 16px 9px 0; background: none;
}
:is(#syntax, #usage) .doc > table th { font: 500 11.5px/1.5 var(--mono); letter-spacing: 0.06em; color: var(--dim); }

/* 그림 칸은 FIG 틀처럼 실선, 격자 없는 종이 */
:is(#syntax, #usage, #playground) .mdv-block .mdv-view { border: 1px solid var(--rule); border-radius: 0; background: var(--paper); }
:is(#syntax, #usage, #playground) .mdv-block[data-mdv-hidden]::after { border-radius: 0; }
.mdv-source .try {
  border-radius: 0; border-color: var(--rule); background: var(--paper); color: var(--ink);
  font: 500 11.5px/1.6 var(--mono); letter-spacing: 0.04em;
}
.mdv-source .try:hover { border-color: var(--dim); color: var(--warm); }

#playground .pg-bar { background: var(--paper); }
#playground :is(select, button) {
  border-radius: 0; border: 1px solid var(--rule); background: var(--paper); color: var(--ink); cursor: pointer;
  padding: 6px 12px; font: 500 12.5px/1.4 var(--mono); letter-spacing: 0.04em;
}
#playground :is(select, button):hover { border-color: var(--dim); }
#pg-status { font: 12px/1.5 var(--mono); }
#pg-input { background: var(--sheet); font: 13.5px/1.7 var(--mono); }
#pg-result-text { border-radius: 0; font: 12px/1.6 var(--mono); }

footer.site { background: var(--paper); color: var(--dim); font: 12px/1.7 var(--mono); }
footer.site pre { border-radius: 0; background: var(--sheet); }
footer.site summary { cursor: pointer; }

@media (max-width: 900px) {
  /* 판의 가이드 CSS 는 그림 칸을 첫 열로 옮기는 규칙이 원래 규칙보다 약해, 그림이 폭 2px 둘째 열에 남는다 */
  :is(#syntax, #usage) .doc .mdv-block { grid-template-columns: minmax(0, 1fr); }
  :is(#syntax, #usage) .doc .mdv-block > :is(.mdv-source, .mdv-view, .mdv-warnings, .mdv-help) { grid-column: 1; grid-row: auto; }
  :is(#syntax, #usage) .doc .mdv-block[data-mdv-hidden]::after { grid-column: 1; }
  :is(#syntax, #usage) .doc > table { display: block; overflow-x: auto; }
}
`;
