import type { KindRegistry } from './kinds/registry';
import type { BlockRole } from './model';

export const TEXT_FENCE = '"""';
export const VALUE = /^([^\s:][^:]*?)\s*:(?:\s+(.*))?$/;
const ROLE = /^(define|use)(?:\s+(.*))?$/;

interface SourceLine {
  indent: number;
  text: string;
}

export const isNoise = (l: SourceLine): boolean => l.text === '' || l.text.startsWith('//');

/** 조각은 쓰는 줄보다 뒤에 정의할 수 있어 해석과 완성 모두 블록 전체에서 먼저 찾는다. */
export function inspectBlock(lines: SourceLine[], registry: KindRegistry, fragment = false) {
  const parts = new Map<number, string>();
  let start = -1;
  let meaningful = 0;
  let nextIndent = 0;
  const canDefine = !registry.get('define');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (isNoise(line)) continue;
    if (canDefine && !line.indent && nextIndent > 0) {
      const match = ROLE.exec(line.text);
      if (match?.[1] === 'define') parts.set(i, (match[2] ?? '').trim());
    }
    nextIndent = line.indent;
    start = i;
    meaningful++;
  }

  const first = lines[start];
  let role: BlockRole = 'draw';
  let name = '';
  if (!fragment && first) {
    if (first.text === '/help' && meaningful === 1) role = 'help';
    else if (!first.indent && first.text === 'config') role = 'config';
    else if (!first.indent) {
      const match = ROLE.exec(first.text);
      if (match && !registry.get(match[1]!)) {
        name = (match[2] ?? '').trim();
        if (match[1] === 'define' && !parts.has(start)) role = 'define';
        if (match[1] === 'use' && ![...parts.values()].includes(name)) role = 'use';
      }
    }
  }
  return { start, meaningful, parts, role, name };
}
