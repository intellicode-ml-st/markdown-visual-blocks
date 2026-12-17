/**
 * 가이드 빌드: docs/guide/*.md → docs/guide/*.html (파일 하나로 열리는 HTML).
 * 세 쪽을 모두 만든 뒤에 한꺼번에 쓴다. 도중에 멈추면(외부 코드 고지를 만들지 못하는 등) 예전 판이 그대로 남는다.
 * 실행: npm run guide (원고와 결과가 다른 폴더에 있으면 node tools/guide/build.mjs <폴더>)
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { attachNotice, noticeComment } from '../../packages/third-party-notices.mts';
import { inlineScript } from './inline-script.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** 원고(syntax.md, usage.md)를 읽고 HTML 을 쓰는 폴더. 시험은 임시 폴더를 넘긴다 */
const out = process.argv[2] ? resolve(process.argv[2]) : join(root, 'docs', 'guide');
const cache = join(root, 'node_modules', '.cache', 'mdv-guide');
mkdirSync(cache, { recursive: true });
const sample = readFileSync(join(root, 'examples/assets/fig-a.png')).toString('base64');
const define = { GUIDE_SAMPLE_PNG: JSON.stringify('data:image/png;base64,' + sample) };

await build({
  entryPoints: [join(root, 'tools/guide/render.ts')],
  define,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(cache, 'render.mjs'),
  logLevel: 'warning',
});
const page = await build({
  entryPoints: [join(root, 'tools/guide/page.ts')],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  minify: true,
  write: false,
  metafile: true,
  logLevel: 'warning',
});
/** 묶은 스크립트. 함께 묶은 외부 코드(markdown-it 등)가 있으면 그 라이선스 전문을 끝에 붙인다 */
const withNotice = (result) => attachNotice(result.outputFiles[0].text, noticeComment(result.metafile));
const script = inlineScript(withNotice(page));
const playground = await build({
  entryPoints: [join(root, 'tools/guide/playground.ts')],
  define,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  minify: true,
  write: false,
  metafile: true,
  logLevel: 'warning',
});
const playgroundScript = inlineScript(withNotice(playground));

/** 제목을 선택 항목으로, mdv 블록을 편집할 원문으로 쓴다 */
function examplesOf(markdown) {
  const lines = markdown.split('\n');
  const found = [];
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const h = /^#{2,3}\s+(.*)$/.exec(lines[i]);
    if (h) heading = h[1];
    if (!/^```mdv\s*$/.test(lines[i])) continue;
    const end = lines.indexOf('```', i + 1);
    const source = lines.slice(i + 1, end).join('\n');
    const nth = found.filter((f) => f.heading === heading).length;
    found.push({ heading, label: nth ? `${heading} (${nth + 1})` : heading, source });
    i = end;
  }
  return found.map(({ label, source }) => ({ label, source }));
}
const { renderGuide } = await import(pathToFileURL(join(cache, 'render.mjs')).href + `?t=${Date.now()}`);

/** 화면 모드. 그리기 전에 정해서 깜빡이지 않게 하고, 단추로 바꾼 것은 기억한다 */
const THEME_HEAD = `<script>(function(){var t;try{t=localStorage.getItem('mdv-guide-theme')}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t})()<\/script>`;
const THEME_BUTTON = '<button class="theme" id="theme" type="button"></button>';
const THEME_SCRIPT = `<script>(function(){var b=document.getElementById('theme'),r=document.documentElement;function show(){b.textContent=r.dataset.theme==='dark'?'밝은 화면으로':'어두운 화면으로'}b.addEventListener('click',function(){r.dataset.theme=r.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('mdv-guide-theme',r.dataset.theme)}catch(e){}show()});show()})()<\/script>`;

const PAGES = [
  { file: 'syntax', title: '문법 가이드' },
  { file: 'usage', title: '사용 가이드' },
  { file: 'playground', title: '플레이그라운드', playground: true },
];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const style = readFileSync(join(root, 'tools/guide/style.css'), 'utf8');
/** 만든 쪽. 모두 만든 뒤에 쓴다 */
const built = [];

for (const current of PAGES) {
  if (current.playground) continue;
  const { body, headings } = renderGuide(readFileSync(join(out, `${current.file}.md`), 'utf8'));
  const nav = PAGES.map(
    (p) => `<a class="page${p === current ? ' on' : ''}" href="${p.file}.html">${esc(p.title)}</a>`,
  ).join('');
  const toc = headings
    .filter((h) => h.level === 2 || h.level === 3)
    .map((h) => `<a class="l${h.level}" href="#${h.id}">${esc(h.text)}</a>`)
    .join('');
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MD 비주얼 블록 — ${esc(current.title)}</title>
<style>${style}</style>
${THEME_HEAD}
</head>
<body>
<nav><div class="brand">MD 비주얼 블록</div><div class="pages">${nav}</div>${THEME_BUTTON}<div class="toc">${toc}</div></nav>
<main class="doc">${body}</main>
${THEME_SCRIPT}
<script>${script}</script>
</body>
</html>
`;
  built.push({ file: current.file, html });
}

{
  const examples = [
    ...examplesOf(readFileSync(join(out, 'syntax.md'), 'utf8')),
    ...examplesOf(readFileSync(join(root, 'examples/11-authoring.md'), 'utf8')),
  ];
  const nav = PAGES.map(
    (p) => `<a class="page${p.playground ? ' on' : ''}" href="${p.file}.html">${esc(p.title)}</a>`,
  ).join('');
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MD 비주얼 블록 — 플레이그라운드</title>
<style>${style}</style>
${THEME_HEAD}
</head>
<body class="pg">
<header class="pg-bar">
<div class="brand">MD 비주얼 블록</div>
<div class="pages">${nav}</div>
<select id="pg-examples-list" aria-label="예제"><option value="">예제 불러오기…</option></select>
<button id="pg-link" type="button">주소 복사</button>
<button id="pg-convert" type="button">HTML로 변환</button>
${THEME_BUTTON}
<span id="pg-status"></span>
</header>
<div class="pg-panes">
<textarea id="pg-input" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="블록 내용"></textarea>
<div id="pg-out" class="pg-out"></div>
</div>
<script type="application/json" id="pg-examples">${JSON.stringify(examples).replace(/</g, '\\u003c')}</script>
${THEME_SCRIPT}
<script>${playgroundScript}</script>
</body>
</html>
`;
  built.push({ file: 'playground', html });
}

for (const { file, html } of built) {
  writeFileSync(join(out, `${file}.html`), html);
  console.log(relative(root, join(out, `${file}.html`)));
}
