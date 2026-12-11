/**
 * 사용자가 적은 이름으로 찾는 사전.
 * 일반 객체는 `constructor`, `toString` 같은 이름을 물려받는다. 그 이름을 사용자가 적으면 없는 값이 있는 것으로 읽힌다.
 * 사전은 물려받는 것이 없게 만들고, 남이 만든 객체에서 찾을 때는 자신의 것만 본다.
 */
export function dict<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** 자신이 가진 것만 찾는다 */
export function own<T>(table: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return table !== undefined && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}
