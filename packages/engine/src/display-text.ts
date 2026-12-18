import { VARIABLE_NAME, objectPrefix } from './block-syntax';
import type { KindDefinition } from './kinds/registry';
import type { TextPart } from './model';
import type { MessageCode } from './tables';

export const PLACEHOLDER = new RegExp('^\\$(' + VARIABLE_NAME.source + ')$', 'u');

/** 해석과 자동 완성이 같은 경계에서 속성과 크기를 찾도록 인용 부분의 길이만 남긴다. */
export function scanLine(
  source: string,
  kind?: Pick<KindDefinition, 'shape' | 'slot'>,
  styles?: ReadonlySet<string>,
) {
  // 도형의 내용이 시작하는 자리에서만 인용을 연다. 본문과 경로의 따옴표는 일반 글자다.
  if (
    kind &&
    (!kind.shape ||
      kind.slot ||
      !source.includes('"') ||
      !styles ||
      !objectPrefix(source, styles).rest.startsWith('"'))
  )
    return { outside: source, inside: false };
  let inside = false;
  let outside = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (inside && ch === '\\' && i + 1 < source.length) {
      outside += '__';
      i++;
      continue;
    }
    if (ch === '"') inside = !inside;
    outside += inside || ch === '"' ? '_' : ch;
  }
  return { outside, inside };
}

type Report = (code: MessageCode, line: number, arg?: string) => void;
interface DisplayText {
  text: string;
  template?: TextPart[];
}

/** 값이 들어갈 자리만 남긴다. 글자로 적은 달러와 이미 받은 값은 이후 단계가 해석하지 않는다. */
export function readText(source: string, line: number, warn: Report): DisplayText {
  if (!source.startsWith('"')) {
    const name = PLACEHOLDER.exec(source)?.[1];
    if (name) return { text: source, template: [{ name, raw: source }] };
    if (/["$]/.test(source)) warn('quote-text', line, source);
    return { text: source };
  }
  const variable = new RegExp(
    '\\$(?:(' + VARIABLE_NAME.source + ')|\\{(' + VARIABLE_NAME.source + ')\\})',
    'uy',
  );
  const parts: TextPart[] = [];
  let literal = '';
  const problems = new Set<MessageCode>();
  for (let i = 1; i < source.length; i++) {
    const ch = source[i]!;
    if (ch === '"') {
      if (i !== source.length - 1) break;
      for (const code of problems) warn(code, line, source);
      if (!parts.length) return { text: literal };
      if (literal) parts.push(literal);
      return { text: joinText(parts), template: parts };
    }
    if (ch === '\\') {
      const escaped = source[i + 1];
      if (escaped === '"' || escaped === '$' || escaped === '\\') {
        literal += escaped;
        i++;
        continue;
      }
      problems.add('bad-escape');
    }
    if (ch === '$') {
      variable.lastIndex = i;
      const match = variable.exec(source);
      if (match) {
        if (literal) parts.push(literal);
        literal = '';
        parts.push({ name: (match[1] ?? match[2])!, raw: match[0], unbraced: !!match[1] });
        i += match[0].length - 1;
        continue;
      }
      problems.add('bad-variable');
    }
    literal += ch;
  }
  warn('quote-text', line, source);
  return { text: source };
}

export function joinText(parts: TextPart[]): string {
  return parts.map((p) => (typeof p === 'string' ? p : p.raw)).join('');
}
