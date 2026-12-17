/**
 * 다른 블록의 정의를 쓰는 예제를 플레이그라운드에서도 그려지게 한다.
 * 가이드는 문서 전체를 그리므로 사용 블록(use 이름)이 같은 문서의 정의 블록(define 이름)을 찾는다.
 * 사용 블록 하나만 떼어 열면 정의가 없어 MDV4006 이 난다. 그래서 필요한 정의 블록과 그 블록을
 * 각각 울타리로 감싼 Markdown 문서로 만든다. 예제 목록(빌드 때)과 직접 고쳐 보기(페이지에서)가 같이 쓴다.
 *
 * 빌드가 이 파일을 태그 폴더로 복사해 묶는다. 아무것도 가져오지 않는다.
 */

/** 정의 블록의 이름: 첫 줄이 define 이름 이고 그 아래가 들여쓰이지 않은 블록 (들여쓰였으면 블록 안의 조각) */
function definedBy(source: string): string | undefined {
  const [first, next] = source.split('\n');
  const name = /^define\s+(\S+)\s*$/.exec(first ?? '')?.[1];
  return name !== undefined && next !== undefined && !/^\s/.test(next) ? name : undefined;
}

/** 블록이 쓰는 이름 가운데 그 블록 안에 정의가 없는 것 */
function needs(source: string): string[] {
  const local = new Set([...source.matchAll(/^define\s+(\S+)/gm)].map((m) => m[1]));
  const used = [...source.matchAll(/^\s*use\s+(\S+)/gm)].map((m) => m[1] ?? '');
  return [...new Set(used)].filter((name) => !local.has(name));
}

/** 원문 안의 어떤 백틱 줄보다 긴 울타리로 감싼다 */
function fenced(source: string): string {
  const longest = Math.max(0, ...[...source.matchAll(/^\s*(`+)/gm)].map((m) => m[1]?.length ?? 0));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}mdv\n${source}\n${fence}\n`;
}

/**
 * source: 열 블록의 원문. blocks: 같은 문서의 모든 블록 원문(문서 순서).
 * 문서의 정의 블록을 쓰지 않으면 source 를 그대로, 쓰면 정의 블록(문서 순서)과 source 를 담은 Markdown 문서를 돌려준다.
 */
export function withDefinitions(source: string, blocks: readonly string[]): string {
  const trim = (s: string): string => s.replace(/\n+$/, '');
  const own = trim(source);
  const all = blocks.map(trim);
  const wanted = new Set<string>();
  const queue = needs(own);
  while (queue.length > 0) {
    const name = queue.shift() as string;
    const block = all.find((b) => definedBy(b) === name);
    if (block === undefined || wanted.has(block) || block === own) continue;
    wanted.add(block);
    queue.push(...needs(block));
  }
  if (wanted.size === 0) return source;
  return [...all.filter((b) => wanted.has(b)), own].map(fenced).join('\n');
}
