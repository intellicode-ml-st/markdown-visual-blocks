/**
 * artifact 페이지 빌드: main 의 한 판(태그)에서 가이드 두 쪽과 플레이그라운드를 HTML 한 파일로 묶는다.
 *
 * 태그를 임시 폴더에 꺼내 그 안에서 npm ci 를 하고, 이 폴더의 브라우저 파일(BROWSER_FILES)만 복사해
 * 묶는다. 패키지가 서로를 @mdv/engine 같은 이름으로 가져오므로, dev 체크아웃의 node_modules 로 묶으면 dev 의
 * 엔진이 섞인다. 그래서 묶인 파일이 하나라도 그 폴더 밖이면 멈춘다. 엔진, 화면 실행부, 가이드 원고, 고지 모듈은
 * 모두 태그의 것이다.
 *
 * 실행: npm run artifact [-- <태그>] [-- --out <파일>]
 *   태그는 origin 의 판 번호 태그만 받는다(release-tag.mts). 주지 않으면 origin/main 에 가장 가까운 것.
 *   그 태그가 가리키는 커밋으로 빌드한다. 결과는 release/artifact/index.html (git 이 무시한다)
 * 올리기는 이 도구가 하지 않는다. Claude 세션이 확인받고 올린다 (docs/workflow.md 2절)
 */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { composePage, examplesOf, pageFingerprint, usageForArtifact } from './compose.mts';
import { guideExampleSources, readExampleFiles } from './examples.mts';
import { outsideInputs } from './inputs.mts';
import { heroCheck, introMarkdown, introSource } from './intro.mts';
import { pickTag, remoteVersionTags } from './release-tag.mts';

const here = dirname(fileURLToPath(import.meta.url));
/** 태그 폴더로 복사해 묶는 브라우저 쪽 파일. dev 에서 오는 것은 이것뿐이다 */
const BROWSER_FILES = ['page.ts', 'app.ts', 'hero.ts', 'ids.mts', 'definitions.mts', 'fences.mts'];
/** artifact 한 페이지의 한도 */
const MAX_BYTES = 16 * 1024 * 1024;

class Stop extends Error {}
const stop = (message) => {
  console.error(message);
  process.exit(2);
};
const run = (command, args, cwd) => spawnSync(command, args, { cwd, encoding: 'utf8' });

const args = process.argv.slice(2);
let out;
let tag;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = args[++i] && resolve(args[i]);
  else if (tag === undefined && !args[i].startsWith('-')) tag = args[i];
  else stop(`알 수 없는 인자: ${args[i]}\n쓰는 법: npm run artifact [-- <태그>] [-- --out <파일>]`);
}
if (args.includes('--out') && !out) stop('--out 뒤에 파일 경로를 적는다');

const top = run('git', ['rev-parse', '--show-toplevel'], process.cwd());
if (top.status !== 0) stop('저장소 안에서 실행한다');
const root = top.stdout.trim();
const git = (...gitArgs) => run('git', gitArgs, root);
out ??= join(root, 'release', 'artifact', 'index.html');

// 태그는 받지 않는다. 로컬 태그를 옮기거나(같은 이름이 다른 곳을 가리키면 git 이 거절한다) 그것을 보지 않고,
// 원격의 목록(ls-remote)에서 고른다. 고를 수 있는 태그는 main 에 있으므로 그 커밋은 main 과 함께 온다
const fetched = git('fetch', '--quiet', '--no-tags', 'origin', 'main');
if (fetched.status !== 0) stop(`origin 에서 main 을 받지 못했다\n${fetched.stderr}`);
const remote = git('ls-remote', '--tags', 'origin');
if (remote.status !== 0) stop(`origin 의 태그 목록을 받지 못했다\n${remote.stderr}`);
/** 커밋에서 origin/main 까지의 커밋 수. main 에 없으면(받지 않은 커밋이어도) null */
const distance = (commit) =>
  git('merge-base', '--is-ancestor', commit, 'origin/main').status === 0
    ? Number(git('rev-list', '--count', `${commit}..origin/main`).stdout.trim())
    : null;
const picked = pickTag(remoteVersionTags(remote.stdout), tag, distance);
if ('error' in picked) stop(picked.error);
tag = picked.tag;
/** 빌드할 커밋. origin 의 태그가 가리키는 것이다. 같은 이름의 로컬 태그는 보지도 바꾸지도 않는다 */
const commit = picked.commit;
if (git('cat-file', '-e', `${commit}^{commit}`).status !== 0)
  stop(`태그 ${tag} 의 커밋 ${commit} 을 받지 못했다`);

/** 묶은 결과에 태그 폴더 밖의 파일이 있으면 멈춘다 */
function checkInputs(result, work, what) {
  const outside = outsideInputs(result.metafile, work);
  if (outside.length > 0) {
    throw new Stop(
      `${what}에 태그 폴더 밖의 파일이 묶였다. dev 의 코드가 섞인다\n${outside.map((p) => `- ${p}`).join('\n')}`,
    );
  }
}

// macOS 의 임시 폴더는 다른 경로의 연결이다. 실제 경로로 잡아야 esbuild 가 적는 경로와 맞는다
const work = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-artifact-')));
let code = 0;
try {
  const archive = spawnSync('sh', ['-c', 'git archive "$0" | tar -x -C "$1"', commit, work], {
    cwd: root,
    encoding: 'utf8',
  });
  if (archive.status !== 0) throw new Stop(`태그 ${tag} 의 내용을 꺼내지 못했다\n${archive.stderr}`);
  console.log(`태그 ${tag} 를 꺼내 의존성을 설치한다 (커밋 ${commit.slice(0, 12)}, npm ci)`);
  const install = run('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund'], work);
  if (install.status !== 0) throw new Stop(`태그 ${tag} 의 의존성을 설치하지 못했다\n${install.stderr}`);

  mkdirSync(join(work, 'tools', 'artifact'), { recursive: true });
  for (const file of BROWSER_FILES) copyFileSync(join(here, file), join(work, 'tools', 'artifact', file));
  // 예전 태그에는 예제 그림이 없을 수 있다. 현재 작업 트리의 그림으로 대신하지 않는다.
  const png = join(work, 'examples', 'assets', 'fig-a.png');
  const sample = existsSync(png) ? 'data:image/png;base64,' + readFileSync(png).toString('base64') : '';
  const define = { GUIDE_SAMPLE_PNG: JSON.stringify(sample) };
  const page = await build({
    define,
    entryPoints: [join(work, 'tools', 'artifact', 'page.ts')],
    absWorkingDir: work,
    bundle: true,
    platform: 'browser',
    format: 'iife',
    minify: true,
    write: false,
    metafile: true,
    logLevel: 'warning',
  });
  checkInputs(page, work, '페이지 스크립트');

  // 가이드 원고는 태그의 그리기 코드로 그린다
  const renderFile = join(work, '.artifact-render.mjs');
  const render = await build({
    define,
    entryPoints: [join(work, 'tools', 'guide', 'render.ts')],
    absWorkingDir: work,
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: renderFile,
    metafile: true,
    logLevel: 'warning',
  });
  checkInputs(render, work, '가이드 그리기 코드');
  const { renderGuide } = await import(pathToFileURL(renderFile).href);
  // 소개 첫 그림의 사례(손으로 적은 단계, 판의 예제)는 판의 엔진으로 검사한다. 판에 없는 문법을 소개가 보여 주지 않게
  const diagnoseFile = join(work, '.artifact-diagnose.mjs');
  const diagnosed = await build({
    entryPoints: [join(work, 'packages', 'markdown', 'src', 'diagnose.ts')],
    absWorkingDir: work,
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: diagnoseFile,
    metafile: true,
    logLevel: 'warning',
  });
  checkInputs(diagnosed, work, '첫 그림 검사 코드');
  const { diagnose } = await import(pathToFileURL(diagnoseFile).href);
  const check = heroCheck(diagnose);
  const own = await import(pathToFileURL(join(work, 'packages', 'own-notice.mts')).href);
  const notices = await import(pathToFileURL(join(work, 'packages', 'third-party-notices.mts')).href);

  const notice = notices.noticeComment(page.metafile, { cwd: work });
  const syntax = readFileSync(join(work, 'docs', 'guide', 'syntax.md'), 'utf8');
  let intro;
  try {
    intro = introSource(readFileSync(join(work, 'README.md'), 'utf8'));
  } catch (error) {
    throw new Stop(error instanceof Error ? error.message : String(error));
  }
  for (const src of intro.dropped) console.warn(`소개 쪽에서 artifact 가 열지 못하는 그림을 뺐다: ${src}`);
  // 예제 목록: 판의 가이드 빌드와 같은 원고에서. 정의 블록은 원고마다 그 안에서 찾는다
  const examples = guideExampleSources(work).flatMap((text) => examplesOf(text));
  // 첫 그림의 예제 참조(- 01-flow 2)는 판의 examples/ 에서 원문을 꺼낸다
  const exampleFiles = readExampleFiles(join(work, 'examples'));
  // 소개 전용 문구는 dev 쪽(이 도구 옆)에 있다. 글과 예시 이름만 있고, 그림은 판의 예시와 README 짝으로 채운다
  const landing = introMarkdown(readFileSync(join(root, 'tools', 'artifact', 'intro.md'), 'utf8'), {
    examples,
    readme: intro.text,
    check,
    exampleFiles,
  });
  for (const warning of landing.warnings) console.warn(warning);
  const usage = usageForArtifact(readFileSync(join(work, 'docs', 'guide', 'usage.md'), 'utf8'));
  for (const warning of usage.warnings) console.warn(warning);
  const parts = {
    tag,
    banner: own.sourceBanner(tag),
    style: readFileSync(join(work, 'tools', 'guide', 'style.css'), 'utf8'),
    intro: renderGuide(landing.text),
    readme: renderGuide(intro.text),
    syntax: renderGuide(syntax),
    usage: renderGuide(usage.text),
    examples,
    heroCases: landing.cases,
    script: `${own.licenseComment()}\n${notices.attachNotice(page.outputFiles[0].text, notice)}`,
    licenseText: readFileSync(join(work, 'LICENSE'), 'utf8'),
    noticeText: notice.replace(/^\/\*!\n/, '').replace(/\n\*\/$/, ''),
  };
  const html = composePage(parts);
  const bytes = Buffer.byteLength(html);
  if (bytes > MAX_BYTES)
    throw new Stop(`페이지가 ${(bytes / 1048576).toFixed(1)} MiB 라 artifact 한도(16 MiB)를 넘는다`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);

  console.log(`${out} (${Math.round(bytes / 1024)} KB)`);
  console.log(`판: ${tag}`);
  console.log(`지문: ${pageFingerprint(parts)}`);
  const targetFile = join(root, 'tools', 'artifact', 'target.json');
  if (existsSync(targetFile)) {
    const target = JSON.parse(readFileSync(targetFile, 'utf8'));
    console.log(`올릴 곳: ${target.url} (slug ${target.slug})`);
  } else {
    console.log('올릴 곳: 아직 artifact 가 없다(첫 게시 전)');
  }
  console.log(
    '다음: Claude 세션이 올라간 artifact 의 mdv-artifact 표시와 지문을 비교해, 다르면 확인받고 새 버전을 올린다 (docs/workflow.md 2절)',
  );
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(error.message);
  code = 2;
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
