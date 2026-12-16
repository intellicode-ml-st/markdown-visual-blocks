/**
 * 소개 쪽 원고. 태그의 README 앞부분(설치 제목 앞까지)을 그대로 쓴다. 판마다 README 를 따라 바뀐다.
 * artifact 에서 열리지 않는 것만 바꾼다: Markdown 예시로 감싼 mdv 블록은 풀어서 그 자리에서 그리고,
 * 그림 파일(바깥 주소 포함, artifact 는 data: 그림만 연다)은 뺀다. 상대 링크는 그 판의 GitHub 주소로 보낸다.
 */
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
 * 블록 id 는 그릴 때마다 1부터 매기므로, 따로 그려 붙이지 않고 Markdown 하나로 합쳐 한 번에 그리게 한다.
 */
export function introMarkdown(
  copy: string,
  from: { examples: readonly { label: string; source: string }[]; readme: string },
): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const out: string[] = [];
  const parts = copy.split(/^(?=## )/m);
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
    if (name === SECTIONS.hero || name === SECTIONS.gallery) {
      const lines = part.split('\n').flatMap((line) => {
        const item = FIGURE_ITEM.exec(line);
        if (!item) return [line];
        const example = from.examples.find((e) => e.label === item[2]);
        if (!example) {
          warnings.push(`소개 문구의 예시를 판의 문법 가이드에서 찾지 못해 뺐다: ${item[2]}`);
          return [];
        }
        return [`### ${item[1]}`, '', '```mdv', example.source, '```', ''];
      });
      out.push(lines.join('\n'));
    } else if (name === SECTIONS.pair) {
      const pair = pairOf(from.readme);
      if (pair) out.push(`${part.trimEnd()}\n\n${pair}\n\n`);
      else warnings.push('README 에서 **전**/**후** 짝을 찾지 못해 소개의 전과 후 구역을 뺐다');
    } else out.push(part);
  }
  return { text: out.join(''), warnings };
}
