import type { LineFix, Warning } from './model';
import { hintText, MESSAGES, MESSAGE_NUMBERS, type MessageCode } from './tables';

export function makeWarning(
  code: MessageCode,
  line: number,
  arg = '',
  severity: Warning['severity'] = 'recoverable',
  suggestion?: string,
  fix?: LineFix,
): Warning {
  const message = MESSAGES[code](arg) + (suggestion ? hintText(suggestion) : '');
  return { severity, code, ref: `MDV${MESSAGE_NUMBERS[code]}`, message, line, ...(fix && { fix }) };
}

/** 진단 한 줄의 표시 형식. 화면, 결과 창, 알림이 모두 이것을 쓴다 */
export function formatWarning(warning: Pick<Warning, 'severity' | 'ref' | 'line' | 'message'>): string {
  const grade = warning.severity === 'fatal' ? '오류' : '경고';
  return `${grade} ${warning.ref} (줄 ${warning.line}): ${warning.message}`;
}

/** 같은 줄의 같은 경고는 한 번만 담는다 */
export function pushUnique(list: Warning[], warning: Warning): void {
  if (
    !list.some((w) => w.code === warning.code && w.line === warning.line && w.message === warning.message)
  ) {
    list.push(warning);
  }
}
