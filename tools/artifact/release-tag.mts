/**
 * artifact 로 만들 판 고르기. 페이지는 판과 그 판의 소스 주소(GitHub 의 태그)를 보이므로, 원격에 있는 판 번호 태그만 쓴다.
 * 로컬에만 있는 태그, 브랜치, 커밋 이름은 받지 않는다. 고른 태그가 가리키는 커밋으로 빌드한다(같은 이름의 로컬 태그와 상관없이).
 */

/** 판 번호의 꼴 (docs/workflow.md 2절): X.Y.Z 또는 X.Y.Z-식별자.n, 앞에 v 없음 */
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/;

export interface RemoteTag {
  name: string;
  commit: string;
}

/** git ls-remote --tags 의 출력에서 판 번호 태그와 그 커밋. 주석 태그는 ^{} 줄(가리키는 커밋)을 쓴다 */
export function remoteVersionTags(lsRemote: string): RemoteTag[] {
  const tags = new Map<string, string>();
  for (const line of lsRemote.split('\n')) {
    const m = /^([0-9a-f]+)\s+refs\/tags\/(.+?)(\^\{\})?$/.exec(line.trim());
    if (!m || !VERSION.test(m[2] ?? '')) continue;
    if (m[3] || !tags.has(m[2] ?? '')) tags.set(m[2] ?? '', m[1] ?? '');
  }
  return [...tags].map(([name, commit]) => ({ name, commit }));
}

/**
 * wanted 가 없으면 origin/main 에 가장 가까운 원격 판 태그. distance 는 커밋에서 origin/main 까지의 커밋 수이고,
 * main 에 없으면 null 이다.
 */
export function pickTag(
  tags: readonly RemoteTag[],
  wanted: string | undefined,
  distance: (commit: string) => number | null,
): { tag: string; commit: string } | { error: string } {
  if (wanted !== undefined) {
    const found = tags.find((t) => t.name === wanted);
    if (!found)
      return { error: `${wanted} 는 origin 의 판 번호 태그가 아니다. artifact 에는 공개한 판만 올린다` };
    if (distance(found.commit) === null)
      return { error: `태그 ${wanted} 는 origin/main 에 없다. artifact 에는 main 의 내용만 올린다` };
    return { tag: found.name, commit: found.commit };
  }
  const onMain = tags
    .map((t) => ({ ...t, distance: distance(t.commit) }))
    .filter((t): t is RemoteTag & { distance: number } => t.distance !== null)
    .sort((a, b) => a.distance - b.distance);
  const nearest = onMain[0];
  if (!nearest) return { error: 'origin/main 에 판 번호 태그가 없다. 판을 공개한 뒤에 만든다' };
  return { tag: nearest.name, commit: nearest.commit };
}
