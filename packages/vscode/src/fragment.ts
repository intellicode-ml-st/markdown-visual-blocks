/**
 * VS Code 미리보기가 조각 안에 넣은 문서 단위 표식을 걷어 낸다.
 * 그대로 두면 스크롤 맞춤용 줄 표식과 겹치는 id 가 전용 블록 밖의 동작에 영향을 준다 (AD-I001).
 * 이 표식은 VS Code 의 것이라 어댑터에 둔다. 표식을 지우는 곳은 여기 한 군데다 (R016).
 */
export function cleanFragment(html: string): string {
  return html
    .replace(/<span id="markdown-mermaid"[^>]*><\/span>\s*/g, '')
    .replace(/ data-line="\d+"/g, '')
    .replace(/ class="code-line"/g, '')
    .replace(/class="code-line /g, 'class="')
    .replace(/ code-line"/g, '"')
    .replace(/ code-line /g, ' ');
}

/** 미리보기의 경로 해석과 이미지 추적만 공유한다. 제목 번호는 본문에 남긴다. */
export function createFragmentEnv(host: unknown): Record<string, unknown> {
  if (!host || typeof host !== 'object') return {};
  const { currentDocument, resourceProvider, containingImages } = host as Record<string, unknown>;
  return { currentDocument, resourceProvider, containingImages };
}
