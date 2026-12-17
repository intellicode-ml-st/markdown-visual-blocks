/**
 * 소개 쪽 원고. 태그의 README 앞부분(설치 제목 앞까지)을 그대로 쓴다. 판마다 README 를 따라 바뀐다.
 * artifact 에서 열리지 않는 것만 바꾼다: Markdown 예시로 감싼 mdv 블록은 풀어서 그 자리에서 그리고,
 * 그림 파일(바깥 주소 포함, artifact 는 data: 그림만 연다)은 뺀다. 상대 링크는 그 판의 GitHub 주소로 보낸다.
 */
import { fenceSpans, fenced, isDocument, mdvFences } from './fences.mts';
import { REPO_URL } from './ids.mts';

/** 소개 쪽은 이 제목 앞까지다. 설치와 그 뒤(삭제, 더 읽을 것)는 사용 가이드와 GitHub 가 맡는다 */
export const INTRO_END = '## 설치';

/** ````markdown 으로 감싼 mdv 블록 하나와, 그 뒤에 빈 줄을 두고 오는 그림 한 줄(그 블록을 그린 것) */
const WRAPPED =
  /^````markdown\n(```mdv\n[\s\S]*?\n```)\n````\n(?:[ \t]*\n)*(?:!\[[^\]\n]*\]\([^)\n]*\)[ \t]*\n)?/gm;
const IMAGE = /!\[[^\]\n]*\]\(([^)\s]*)[^)\n]*\)/g;

export interface IntroSource {
  text: string;
  /** 뺀 그림 가운데 예시 블록을 그린 것이 아닌 것. 빌드가 알린다 */
  dropped: string[];
}

export function introSource(readme: string): IntroSource {
  const end = readme.search(/^## 설치[ \t]*$/m);
  if (end < 0)
    throw new Error(
      `README 에 '${INTRO_END}' 제목이 없다. 소개 쪽을 어디까지 쓸지 tools/artifact/intro.mts 를 고친다`,
    );
  const dropped: string[] = [];
  const text = readme
    .slice(0, end)
    .replace(WRAPPED, '$1\n\n')
    .replace(IMAGE, (_, src: string) => {
      dropped.push(src);
      return '';
    });
  return { text, dropped };
}

/** 그린 소개 쪽의 상대 링크. 가이드 원고와 플레이그라운드는 페이지 안의 쪽으로, 나머지는 그 판의 GitHub 파일로 */
export function absoluteLinks(html: string, tag: string): string {
  return html.replace(/href="(?![a-z][a-z0-9+.-]*:|#)([^"]*)"/gi, (_, path: string) => {
    const file = path.replace(/^\.\//, '');
    const page = /^docs\/guide\/(syntax|usage|playground)\.(?:md|html)(?:#.*)?$/.exec(file);
    return page ? `href="#${page[1]}"` : `href="${REPO_URL}/blob/${tag}/${file}"`;
  });
}

/** 소개 전용 문구(tools/artifact/intro.md)의 구역 이름. landing.mts 가 이 이름으로 구역을 알아본다 */
export const SECTIONS = {
  hero: '첫 그림',
  gallery: '무엇을 그릴 수 있나',
  pair: '전과 후',
  points: '원칙',
  uses: '쓰는 곳',
  end: '끝',
} as const;
const KNOWN: readonly string[] = Object.values(SECTIONS);
/** 예시 목록의 항목: - **캡션** 예시 이름 */
const FIGURE_ITEM = /^- \*\*(.+?)\*\*\s+(.+?)\s*$/;

/** 첫 그림의 사례 하나. 단계는 원문 스냅숏이고 마지막이 끝 그림이다 */
export interface HeroCase {
  name: string;
  steps: string[];
}

/** 예제 참조 줄: - 01-flow 2 (판의 examples/01-flow.md 의 두 번째 mdv 블록). 끝에 이름을 적으면 그 이름 */
const EXAMPLE_REF = /^- (\d\d-[a-z0-9-]+) (\d+)(?:[ \t]+(.+?))?\s*$/;

/** mdv 울타리 내용들 (끝 줄바꿈 없이). 예제 파일을 그리는 것과 같은 규칙(fences.mts) */
const fencesOf = (text: string): string[] => mdvFences(text).map((f) => f.source);

type HeroItem =
  | { kind: 'own'; name?: string; fences: string[] }
  | { kind: 'ref'; stem: string; index: number; name?: string };

/**
 * 첫 그림 구역을 위에서 아래로 읽는다: ### 이름 과 그 뒤의 울타리들(손으로 적은 사례), 예제 참조 줄.
 * 울타리는 예제 파일을 읽는 것과 같은 규칙(fences.mts)으로 나누므로 긴 울타리, 여는 것보다 긴 닫는 줄도 같게 읽는다.
 * 제목과 참조 줄은 울타리 밖에서만 읽는다. 다른 언어의 울타리는 건너뛰기만 하고 단계로 모으는 것은 mdv 뿐이다
 */
function heroItems(part: string): HeroItem[] {
  const lines = part.split('\n');
  const fences = fenceSpans(part);
  const items: HeroItem[] = [];
  let own: { kind: 'own'; name?: string; fences: string[] } | undefined;
  let next = 0;
  for (let i = 0; i < lines.length; i++) {
    const fence = fences[next];
    if (fence && i === fence.start) {
      if (fence.mdv) {
        if (!own) {
          own = { kind: 'own', fences: [] };
          items.push(own);
        }
        own.fences.push(fence.source);
      }
      next += 1;
      i = fence.end - 1;
      continue;
    }
    const line = lines[i] ?? '';
    const heading = /^### (.+?)\s*$/.exec(line);
    const ref = EXAMPLE_REF.exec(line);
    if (heading) {
      own = { kind: 'own', name: heading[1], fences: [] };
      items.push(own);
    } else if (ref) {
      items.push({ kind: 'ref', stem: ref[1] ?? '', index: Number(ref[2]), name: ref[3] });
      own = undefined;
    }
  }
  return items.filter((item) => item.kind === 'ref' || item.fences.length > 0);
}

type Check = ((source: string) => string[]) | undefined;

/** 원고를 ## 제목 줄 앞에서 나눈다. 울타리 안의 줄은 제목이 아니다. 나눈 것을 이으면 원고 그대로다 */
function sectionsOf(copy: string): string[] {
  const inFence = new Set<number>();
  for (const fence of fenceSpans(copy)) for (let i = fence.start; i < fence.end; i++) inFence.add(i);
  const parts: string[] = [];
  let current: string[] = [];
  copy.split('\n').forEach((line, i) => {
    if (i > 0 && line.startsWith('## ') && !inFence.has(i)) {
      parts.push(current.join('\n') + '\n');
      current = [];
    }
    current.push(line);
  });
  parts.push(current.join('\n'));
  return parts;
}

/** 판의 진단기(packages/markdown 의 diagnose). 문서의 글을 받아 문서 기준 줄 번호로 알린다 */
type Diagnose = (markdown: string) => ReadonlyArray<{ line: number; message: string }>;

/**
 * 첫 그림 사례의 원문 하나를 판의 진단기로 검사한다. 원문을 화면과 같이 블록 하나로 감싸(md 본문의 울타리보다
 * 긴 울타리) 문서로 넘긴다. 백틱 세 개로 감싸면 안쪽 닫는 줄에서 블록이 끝나 그 뒤의 경고를 놓친다.
 * 울타리 줄이 문서의 첫 줄이므로 블록 기준 줄 번호는 하나 당긴다
 */
export const heroCheck =
  (diagnose: Diagnose) =>
  (source: string): string[] =>
    diagnose(fenced(source)).map((d) => `${d.line - 1}줄: ${d.message}`);

/** 손으로 적은 사례. 경고 난 중간 단계는 빼고, 끝 단계에 경고가 나면 사례를 뺀다 */
function ownCase(name: string, fences: string[], check: Check, warnings: string[]): HeroCase | null {
  const problems = fences.map((source) => check?.(source) ?? []);
  const last = problems.length - 1;
  problems.forEach((found, i) => {
    if (found.length === 0) return;
    warnings.push(
      i === last
        ? `소개 첫 그림 '${name}'의 끝 단계에 경고가 있어 뺐다: ${found[0]}`
        : `소개 첫 그림 '${name}'의 ${i + 1}번째 단계에 경고가 있어 뺐다: ${found[0]}`,
    );
  });
  if ((problems[last] ?? []).length > 0) return null;
  return { name, steps: fences.filter((_, i) => (problems[i] ?? []).length === 0) };
}

/** 판의 예제 블록 하나로 된 사례. 이름은 참조 줄에 적은 것, 없으면 예제 파일 제목에서 앞 번호를 뗀 것 */
function exampleCase(
  stem: string,
  index: number,
  name: string | undefined,
  files: Readonly<Record<string, string>> | undefined,
  check: Check,
  warnings: string[],
): HeroCase | null {
  const file = files?.[stem];
  const source = file === undefined ? undefined : fencesOf(file)[index - 1];
  if (file === undefined || source === undefined) {
    warnings.push(`소개 첫 그림의 예제를 판에서 찾지 못해 뺐다: ${stem} ${index}`);
    return null;
  }
  const found = check?.(source) ?? [];
  if (found.length > 0) {
    warnings.push(`소개 첫 그림의 예제 ${stem} ${index}에 경고가 있어 뺐다: ${found[0]}`);
    return null;
  }
  const title = /^# (.+?)\s*$/m.exec(file)?.[1] ?? stem;
  return { name: name ?? title.replace(/^\d+\.\s*/, ''), steps: [source] };
}

/**
 * 첫 그림 구역의 사례들. 판의 엔진으로 검사해(check) 경고 난 것은 뺀다. 구역에는 첫 사례의 끝 원문 하나만
 * 평범한 블록으로 남긴다(스크립트 없이도, 움직임을 줄여도 끝 그림이 보이게). 남은 사례가 없으면 구역을 뺀다.
 */
function heroCases(
  part: string,
  items: HeroItem[],
  from: { check?: Check; exampleFiles?: Readonly<Record<string, string>> },
  warnings: string[],
): { text: string; cases: HeroCase[] } {
  const cases: HeroCase[] = [];
  items.forEach((item, i) => {
    const made =
      item.kind === 'ref'
        ? exampleCase(item.stem, item.index, item.name, from.exampleFiles, from.check, warnings)
        : ownCase(
            item.name ??
              /^title:\s*(.+?)\s*$/m.exec(item.fences[item.fences.length - 1] ?? '')?.[1] ??
              `사례 ${i + 1}`,
            item.fences,
            from.check,
            warnings,
          );
    if (made) cases.push(made);
  });
  const first = cases[0];
  if (!first) return { text: '', cases };
  const head = part.split('\n')[0] ?? '';
  const final = first.steps[first.steps.length - 1] ?? '';
  // 판의 예제 원문에는 백틱 울타리 줄(md 본문)이 있을 수 있어 그보다 긴 울타리로 감싼다
  return { text: `${head}\n\n### ${SECTIONS.hero}\n\n${fenced(final)}\n`, cases };
}

/** README 의 **전**: … 과 그 예시, **후**: … 와 그 예시. 없으면 null */
function pairOf(readme: string): string | null {
  const lines = readme.split('\n');
  const fenceAfter = (from: number): [number, number] | null => {
    const open = lines.findIndex((line, i) => i > from && /^```/.test(line));
    const close = open < 0 ? -1 : lines.findIndex((line, i) => i > open && /^```\s*$/.test(line));
    return close < 0 ? null : [open, close];
  };
  const before = lines.findIndex((line) => line.startsWith('**전**'));
  const first = before < 0 ? null : fenceAfter(before);
  if (!first) return null;
  const after = lines.findIndex((line, i) => i > first[1] && line.trim() !== '');
  if (!lines[after]?.startsWith('**후**')) return null;
  const second = fenceAfter(after);
  return second ? lines.slice(before, second[1] + 1).join('\n') : null;
}

/**
 * 소개 전용 문구에 판의 그림을 채운다. 문구 파일에는 글과 예시 이름만 있고, 그림은 전부 판(태그)에서 온다:
 * 첫 그림과 무엇을 그릴 수 있나의 항목은 문법 가이드의 예시로, 전과 후는 README 의 짝으로.
 * 단, 첫 그림에 `### 이름` 과 mdv 울타리(손으로 적은 단계)나 `- 01-flow 2 [이름]`(판의 예제 참조)를 적으면
 * 그것들이 타이핑 애니메이션의 사례가 된다(판의 엔진으로 검사, cases 로 돌려준다).
 * 블록 id 는 그릴 때마다 1부터 매기므로, 따로 그려 붙이지 않고 Markdown 하나로 합쳐 한 번에 그리게 한다.
 */
export function introMarkdown(
  copy: string,
  from: {
    examples: readonly { label: string; source: string }[];
    readme: string;
    /** 첫 그림 단계 하나를 판의 엔진으로 검사한 경고들. 없으면 검사하지 않는다 */
    check?: (source: string) => string[];
    /** 판의 examples/ 파일들. 열쇠는 .md 를 뺀 파일 이름(01-flow), 값은 파일 전체 */
    exampleFiles?: Readonly<Record<string, string>>;
  },
): { text: string; warnings: string[]; cases: HeroCase[] } {
  const warnings: string[] = [];
  let cases: HeroCase[] = [];
  const out: string[] = [];
  const parts = sectionsOf(copy);
  for (const part of parts) {
    const name = /^## (.+?)\s*$/m.exec(part.split('\n')[0] ?? '')?.[1];
    if (name === undefined) {
      out.push(part);
      continue;
    }
    if (!KNOWN.includes(name))
      warnings.push(
        `소개 문구의 구역 이름이 정해진 것(${KNOWN.join(', ')})이 아니라 평범한 구역으로 둔다: ${name}`,
      );
    const items = name === SECTIONS.hero ? heroItems(part) : [];
    if (items.length > 0) {
      const hero = heroCases(part, items, from, warnings);
      cases = hero.cases;
      out.push(hero.text);
    } else if (name === SECTIONS.hero || name === SECTIONS.gallery) {
      const lines = part.split('\n').flatMap((line) => {
        const item = FIGURE_ITEM.exec(line);
        if (!item) return [line];
        const example = from.examples.find((e) => e.label === item[2]);
        if (!example) {
          warnings.push(`소개 문구의 예시를 판의 문법 가이드에서 찾지 못해 뺐다: ${item[2]}`);
          return [];
        }
        // 예제는 블록 하나의 내용이거나, 정의 블록과 함께 연 문서다(블록 하나를 감싼 문서도 있다)
        const blocks = isDocument(example.source) ? mdvFences(example.source) : [{ source: example.source }];
        if (blocks.length !== 1) {
          warnings.push(`소개 문구의 예시가 다른 블록의 정의를 써서 그림 하나로 넣지 못해 뺐다: ${item[2]}`);
          return [];
        }
        return [`### ${item[1]}`, '', fenced(blocks[0]!.source).trimEnd(), ''];
      });
      out.push(lines.join('\n'));
    } else if (name === SECTIONS.pair) {
      const pair = pairOf(from.readme);
      if (pair) out.push(`${part.trimEnd()}\n\n${pair}\n\n`);
      else warnings.push('README 에서 **전**/**후** 짝을 찾지 못해 소개의 전과 후 구역을 뺐다');
    } else out.push(part);
  }
  return { text: out.join(''), warnings, cases };
}
