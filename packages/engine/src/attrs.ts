import type { SourceValue } from './model';
import { closest } from './suggest';
import { COLORS, COLOR_VALUES, type MessageCode } from './tables';

/**
 * 속성 값의 표기를 읽는다 (syntax-spec 4절, 7절). 뜻을 정하는 것은 쓰는 쪽이다.
 */

export interface Amount {
  /** 앞에 + 나 - 가 붙은 증감 표기인가 */
  delta: boolean;
  value: number;
}

const AMOUNT = /^([+-]?)(\d+(?:\.\d+)?)$/;
const SIZE = /^(\d+(?:\.\d+)?)(%?)$/;
const RATIO = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/;

/** "200", "+20", "-2" */
export function parseAmount(text: string): Amount | undefined {
  const match = AMOUNT.exec(text.trim());
  if (!match) return undefined;
  const value = Number(match[2]);
  if (!Number.isFinite(value)) return undefined;
  if (match[1] === '') return { delta: false, value };
  return { delta: true, value: match[1] === '-' ? -value : value };
}

/** "8", "8 16", "+4" 처럼 띄어 쓴 여러 값 */
export function parseAmounts(text: string): Amount[] | undefined {
  const parts = text.trim().split(/\s+/);
  const amounts = parts.map(parseAmount);
  return amounts.every((a): a is Amount => a !== undefined) ? amounts : undefined;
}

/** "@30%", "@120" 의 값 부분 */
export function parseSize(text: string): { percent: boolean; value: number } | undefined {
  const match = SIZE.exec(text.trim());
  if (!match) return undefined;
  return { percent: match[2] === '%', value: Number(match[1]) };
}

/** 색 이름 또는 16진수 표기를 #rrggbb 로. none 은 그대로 */
export function parseColor(text: string, names: Readonly<Record<string, string>>): string | undefined {
  const value = text.trim().toLowerCase();
  if (value === 'none') return 'none';
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  if (/^#[0-9a-f]{3}$/.test(value)) return '#' + Array.from(value.slice(1), (c) => c + c).join('');
  return Object.prototype.hasOwnProperty.call(names, value) ? names[value] : undefined;
}

/** "16:9" 를 높이/폭 의 비로 */
export function parseRatio(text: string): number | undefined {
  const match = RATIO.exec(text.trim());
  if (!match) return undefined;
  const w = Number(match[1]);
  const h = Number(match[2]);
  return w > 0 && h > 0 ? h / w : undefined;
}

type Attrs = Record<string, SourceValue>;
/** 도형과 연결선이 같은 값 검사와 수정 후보를 사용한다. */
export function attributeReaders(
  warn: (code: MessageCode, line: number, arg: string, suggestion?: string) => void,
) {
  function amountOf(attrs: Attrs, key: string): Amount | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    const amount = parseAmount(attr.value);
    if (!amount) warn('bad-value', attr.line, `${key}: ${attr.value}`);
    return amount;
  }

  /** 기준값에 속성을 적용한다. 0보다 작아지면 0으로 두고 경고한다 (syntax-spec 4절) */
  function applied(attrs: Attrs, key: string, base: number): number {
    const amount = amountOf(attrs, key);
    if (!amount) return base;
    const value = amount.delta ? base + amount.value : amount.value;
    if (value < 0) {
      warn('negative-size', attrs[key]!.line, `${key}: ${attrs[key]!.value}`);
      return 0;
    }
    return value;
  }

  function choice<T extends string>(attrs: Attrs, key: string, allowed: readonly T[]): T | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    if ((allowed as readonly string[]).includes(attr.value)) return attr.value as T;
    warn('bad-value', attr.line, `${key}: ${attr.value}`, closest(attr.value, allowed));
    return undefined;
  }

  function colorOf(attrs: Attrs, key: string): string | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    const color = parseColor(attr.value, COLORS);
    if (!color) warn('bad-value', attr.line, `${key}: ${attr.value}`, closest(attr.value, COLOR_VALUES));
    return color;
  }

  return { amountOf, applied, choice, colorOf };
}
