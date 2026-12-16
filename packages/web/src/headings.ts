export const headings = 'h1,h2,h3,h4,h5,h6';
export const headingIdPrefix = 'mdv-heading-';

/** 화면 사본과 저장 사본 모두 칸 안에서 출발해 그 칸의 제목으로 가는 링크만 옮긴다. */
export function nameHeadings(body: Element, slotId: string, occupied: (id: string) => boolean): void {
  const titles = body.querySelectorAll<HTMLElement>(headings);
  if (!titles.length) return;
  const ids = new Map<string, string>();
  const counts = new Map<string, number>();
  const prefix = headingIdPrefix + slotId.replace(/[^a-zA-Z0-9_-]/g, '-') + '-';
  titles.forEach((heading, index) => {
    const original = heading.dataset.mdvHeading ?? heading.id;
    if (!original) return;
    delete heading.dataset.mdvHeading;
    let id = prefix + index;
    while (occupied(id)) id += '-';
    heading.id = id;
    // 호스트가 같은 이름에 번호를 붙이지 않았으면 이 칸 안에서만 센다.
    const count = counts.get(original) ?? 0;
    counts.set(original, count + 1);
    if (!count) ids.set(original, id);
    else if (!ids.has(original + '-' + count)) ids.set(original + '-' + count, id);
  });
  if (!ids.size) return;
  body.querySelectorAll('a').forEach((link) => {
    if (link.closest('svg,math')) return;
    for (const name of ['href', 'data-href']) {
      const href = link.getAttribute(name);
      if (!href?.startsWith('#')) continue;
      let key = href.slice(1);
      try {
        key = decodeURIComponent(key);
      } catch {
        /* 잘못된 이스케이프는 원문으로 비교한다. */
      }
      const id = ids.get(key);
      if (id) link.setAttribute(name, '#' + id);
    }
  });
}
