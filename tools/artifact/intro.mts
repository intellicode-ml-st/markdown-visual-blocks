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
