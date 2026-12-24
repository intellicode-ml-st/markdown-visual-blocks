/**
 * 문서에 적힌 이미지 경로로 찾아볼 파일 이름들. 앞의 것부터 찾는다. 파일은 읽지 않는다.
 * 검사와 변환, 어댑터마다 찾는 이름이 다르면 검사를 통과한 이미지가 그림에서 빠진다. 모두 이 목록을 쓴다.
 *
 * 적힌 그대로가 먼저다. 이름에 %20 이나 ? 가 그대로 든 파일이 있을 수 있다.
 * 없으면 미리보기처럼 주소로 본다: %20 을 빈칸으로 풀고, 뒤에 붙은 ?와 #을 뗀다.
 */
export function imageNames(source: string): string[] {
  const names = [source, source.replace(/[?#].*$/, '')].flatMap((name) => {
    try {
      return [name, decodeURIComponent(name)];
    } catch {
      // 100%.png 처럼 주소로 풀 수 없는 이름
      return [name];
    }
  });
  return [...new Set(names)];
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };

/** 그린 HTML 의 속성에서 읽은 경로를 문서에 적힌 글자로 되돌린다. markdown-it 이 바꾸는 네 글자만 본다 */
export function fromAttribute(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot);/g, (entity) => ENTITIES[entity]!);
}
