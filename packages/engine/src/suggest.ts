/** 삽입, 삭제, 교체, 이웃 글자 뒤바꿈을 한 번으로 센다. 이전 두 줄만 보관한다. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, before[j - 2]! + 1);
      }
      next.push(cost);
    }
    before = row;
    row = next;
  }
  return row[b.length]!;
}

/** 짧은 말은 한 글자, 긴 말은 두 글자까지. 동점이거나 너무 긴 입력에는 짐작하지 않는다. */
export function closest(input: string, choices: Iterable<string>): string | undefined {
  if (input.length < 2 || input.length > 64) return;
  const word = input.toLowerCase();
  const limit = word.length >= 6 ? 2 : 1;
  let best = limit + 1;
  let match: string | undefined;
  for (const choice of choices) {
    if (choice.length < 2 || Math.abs(choice.length - word.length) > limit) continue;
    if (choice === input) return;
    const cost = distance(word, choice.toLowerCase());
    if (cost < best) {
      best = cost;
      match = choice;
    } else if (cost === best && choice !== match) match = undefined;
  }
  return match;
}

const MAX_REFERENCE_NAMES = 256;
/** 한 블록에서 여러 정의를 펼쳐도 이름 비교 한도는 함께 쓴다. */
export const referenceBudget = () => ({ remaining: 10_000 });

/** 같은 블록과 이름 범위 안에서만 결과를 재사용한다. 후보를 일부만 보면 동점을 놓칠 수 있다. */
export function referenceHints(
  groups: Iterable<string>[],
  budget = referenceBudget(),
): (name: string) => string | undefined {
  const names = new Set<string>();
  for (const group of groups) {
    for (const name of group) {
      names.add(name);
      if (names.size > MAX_REFERENCE_NAMES || names.size > budget.remaining) return () => undefined;
    }
  }
  const hints = new Map<string, string | undefined>();
  return (name) => {
    if (!names.size) return;
    if (!hints.has(name)) {
      if (names.size > budget.remaining) return;
      budget.remaining -= names.size;
      hints.set(name, closest(name, names));
    }
    return hints.get(name);
  };
}

/** 빠진 공백이나 잘못 쓴 구분자만 고쳐, 사용자가 적은 값을 그대로 보여 준다. */
export function attributeHint(text: string, keys: Iterable<string>): string | undefined {
  if (text.length > 100) return;
  const match = /^([a-z][\w-]*)(\s*[:=]\s*|\s+)(\S.*)$/i.exec(text);
  if (!match) return;
  const names = new Set(keys);
  // 구분자까지 빠졌다면 정확한 키만 받는다. 오브젝트 줄을 속성으로 짐작하지 않는다.
  const key = names.has(match[1]!) ? match[1] : match[2]!.trim() ? closest(match[1]!, names) : undefined;
  if (key) return `${key}: ${match[3]}`;
}
