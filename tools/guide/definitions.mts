/**
 * 다른 블록의 정의를 쓰는 블록을 플레이그라운드에서도 그려지게 한다.
 * 가이드는 문서 전체를 그리므로 사용 블록(use 이름)이 같은 문서의 정의 블록(define 이름)을 찾는다.
 * 사용 블록 하나만 떼어 열면 정의가 없어 MDV4006 이 난다. 그래서 필요한 정의 블록과 그 블록을
 * 각각 울타리로 감싼 Markdown 문서로 만든다. 예제 목록과 가이드 쪽의 '직접 고쳐 보기'가 같이 쓴다(빌드 때).
 *
 * artifact 페이지(tools/artifact, dev 전용)의 definitions.mts 와 같은 규칙이다. 이 파일은 main 에도 가므로 그쪽을
 * 가져다 쓰지 않는다. tools/artifact/definitions.test.ts 가 같은 시험(엔진의 describeBlock 과 저장소 원고 대조
 * 포함)을 두 구현에 돌린다. 엔진의 describeBlock 은 쓰는 이름을 알려 주지 않아서 엔진을 부르지 않고 원문을 읽고,
 * 읽는 규칙은 엔진(block-syntax.ts 의 inspectBlock, parse.ts)과 같게 둔다.
 */
import { fenced, isDocument } from './fences.mts';

/** 블록의 역할을 정하는 첫 줄 (엔진의 ROLE). 이름은 줄 끝까지 */
const ROLE = /^(define|use)(?:\s+(.*))?$/;
/** 조각을 쓰는 줄에서 조각 이름 뒤에 오는 것: #이름 .스타일 @크기 {속성} */
const AFTER_PART = /\s+[#.@{].*$/;
/** 조각을 쓰는 줄의 첫 낱말. repeat 은 표의 행마다 조각을 쓴다(0.1.0-rc.1 뒤의 엔진) */
const USING = new Set(['use', 'repeat']);
/** 새 판의 $이름 = 값과 예전 태그의 이름: 값 모두 여러 줄 글을 열 수 있다. */
const ASSIGNMENT = /^\$[\p{L}_][\p{L}\p{N}_]*\s*=\s*(.*)$/u;
const LEGACY_FENCE = /^[^\s:][^:]*?\s*:\s+"""$/;
/** 아래의 들여쓴 줄을 해석하지 않고 글로 받는 종류 (엔진 종류 정의에서 children: 'body') */
const BODY_KINDS = new Set(['md', 'table']);
const TEXT_FENCE = '"""';

interface Line {
  indent: number;
  text: string;
}

function linesOf(source: string): Line[] {
  return source.split(/\r?\n/).map((raw) => ({
    indent: (/^[ \t]*/.exec(raw)?.[0] ?? '').replace(/\t/g, '  ').length,
    text: raw.trim(),
  }));
}

/** 빈 줄과 주석은 역할과 들여쓰기 판단에서 건너뛴다 (엔진의 isNoise) */
const isNoise = (l: Line): boolean => l.text === '' || l.text.startsWith('//');

interface Inspected {
  role: 'define' | 'use' | 'other';
  name: string;
  /** 역할을 정한 첫 줄 */
  first: number;
  /** 블록 안 조각의 이름: 들여쓰지 않은 define 이름 줄의 다음 줄이 들여쓰인 것 */
  parts: Set<string>;
}

function inspect(lines: Line[]): Inspected {
  const meaningful = lines.flatMap((l, i) => (isNoise(l) ? [] : [i]));
  const parts = new Set<string>();
  const partLines = new Set<number>();
  meaningful.forEach((i, k) => {
    const next = meaningful[k + 1];
    const match = ROLE.exec(lines[i]!.text);
    if (lines[i]!.indent === 0 && next !== undefined && lines[next]!.indent > 0 && match?.[1] === 'define') {
      parts.add((match[2] ?? '').trim());
      partLines.add(i);
    }
  });
  const first = meaningful[0] ?? -1;
  const line = lines[first];
  const match = line && line.indent === 0 ? ROLE.exec(line.text) : null;
  const name = (match?.[2] ?? '').trim();
  let role: Inspected['role'] = 'other';
  if (match?.[1] === 'define' && !partLines.has(first)) role = 'define';
  if (match?.[1] === 'use' && !parts.has(name.replace(AFTER_PART, ''))) role = 'use';
  return { role, name, first, parts };
}

/** 정의 블록의 이름 */
function definedBy(source: string): string | undefined {
  const block = inspect(linesOf(source));
  return block.role === 'define' && block.name !== '' ? block.name : undefined;
}

/**
 * 블록이 쓰는 이름 가운데 그 블록 안에 정의가 없는 것. 사용 블록은 첫 줄의 이름 하나(아래는 값이다).
 * 그 밖의 블록은 조각을 쓰는 줄(use 이름 …, repeat 이름 …)의 이름. 여러 줄 글(""" 구간), md·table 의 본문,
 * 조각을 쓰는 줄 아래의 값 줄, --- 아래의 값은 글이라 세지 않는다
 */
function needs(source: string): string[] {
  const lines = linesOf(source);
  const block = inspect(lines);
  if (block.role === 'use') return block.name === '' ? [] : [block.name];
  const used = new Set<string>();
  /** 열린 오브젝트 줄. 줄의 주인은 자기보다 얕은 가장 가까운 줄이다(엔진의 ownerOf) */
  const open: { indent: number; using: boolean }[] = [];
  let inText = false;
  let bodyOf: number | undefined;
  for (const l of lines.slice(Math.max(0, block.first + (block.role === 'define' ? 1 : 0)))) {
    if (inText) {
      inText = l.text !== TEXT_FENCE;
      continue;
    }
    if (bodyOf !== undefined && (isNoise(l) || l.indent > bodyOf)) continue;
    bodyOf = undefined;
    if (isNoise(l)) continue;
    if (l.indent === 0 && l.text === '---') break;
    if (l.text === TEXT_FENCE) {
      inText = true;
      continue;
    }
    while (open.length > 0 && open[open.length - 1]!.indent >= l.indent) open.pop();
    // 조각을 쓰는 줄 아래는 조각에 넘기는 값이다. 값이 """ 이면 여러 줄 값이 열린다(그 밖의 줄 끝 """ 는 글자다)
    if (open.at(-1)?.using) {
      const assignment = ASSIGNMENT.exec(l.text);
      inText = assignment ? assignment[1] === TEXT_FENCE : LEGACY_FENCE.test(l.text);
      continue;
    }
    const [word = '', target] = l.text.split(/\s+/);
    const using = USING.has(word) && target !== undefined;
    if (BODY_KINDS.has(word)) bodyOf = l.indent;
    else if (using && !block.parts.has(target)) used.add(target);
    open.push({ indent: l.indent, using });
  }
  return [...used];
}

/**
 * source: 열 블록의 원문. blocks: 같은 문서의 모든 블록 원문(문서 순서).
 * 문서의 정의 블록을 쓰지 않으면 source 를 그대로, 쓰면 정의 블록(문서 순서)과 source 를 담은 Markdown 문서를 돌려준다.
 * 그대로 두면 문서로 읽힐 블록(md 본문에 mdv 울타리를 적은 것)은 울타리로 감싸 블록 하나인 문서로 돌려준다.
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
  if (wanted.size === 0) return isDocument(own) ? fenced(own) : source;
  return [...all.filter((b) => wanted.has(b)), own].map(fenced).join('\n');
}
