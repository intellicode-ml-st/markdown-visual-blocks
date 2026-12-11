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
