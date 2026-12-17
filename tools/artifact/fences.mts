/**
 * Markdown 의 mdv 울타리 읽기. 가이드를 그리는 markdown-it(CommonMark)과 같은 규칙으로 읽어,
 * 예제 목록과 가이드에 보이는 블록이 어긋나지 않게 한다.
 * - 여는 줄: 앞 빈칸 0~3칸, 백틱이나 물결 세 개 이상. 정보 글의 첫 낱말이 mdv 일 때만 예제다.
 * - 닫는 줄: 같은 글자를 여는 줄 이상으로, 뒤에는 빈칸만. 닫는 줄이 없으면 문서 끝까지가 그 블록이다.
 * - 다른 언어 울타리 안의 줄(제목, mdv 울타리)은 글자일 뿐이다.
 */
export interface MdvFence {
  /** 바로 앞의 ## 또는 ### 제목 */
  heading: string;
  /** 울타리 안의 원문 (끝 줄바꿈 없이) */
  source: string;
}

const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;

export function mdvFences(markdown: string): MdvFence[] {
  const lines = markdown.split('\n');
  // 줄바꿈으로 끝나는 문서의 마지막 빈 조각은 줄이 아니다
  if (lines.at(-1) === '') lines.pop();
  const found: MdvFence[] = [];
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const open = OPEN.exec(line);
    // 백틱 울타리의 정보 글에는 백틱이 올 수 없다 (그런 줄은 울타리가 아니다)
    if (!open || (open[1]?.startsWith('`') && open[2]?.includes('`'))) {
      const h = /^#{2,3}\s+(.*?)\s*$/.exec(line);
      if (h) heading = h[1] ?? '';
      continue;
    }
    const marker = open[1] ?? '```';
    const close = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`);
    let end = lines.findIndex((next, j) => j > i && close.test(next));
    if (end < 0) end = lines.length;
    if ((open[2] ?? '').trim().split(/\s+/)[0] === 'mdv') {
      found.push({ heading, source: lines.slice(i + 1, end).join('\n') });
    }
    i = end;
  }
  return found;
}
