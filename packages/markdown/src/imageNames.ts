/**
 * 문서에 적힌 이미지 경로로 찾아볼 파일 이름들. 앞의 것부터 찾는다. 파일은 읽지 않는다.
 * 검사와 변환, 어댑터마다 찾는 이름이 다르면 검사를 통과한 이미지가 그림에서 빠진다. 모두 이 목록을 쓴다.
 *
 * 적힌 그대로가 먼저다. 이름에 %20 이나 ? 가 그대로 든 파일이 있을 수 있다.
 * 다음은 한글처럼 %80 이상인 바이트만 푼 이름이다. 편집기는 그린 HTML 에서 경로를 읽는데, markdown-it 이
 * 한글은 %로 바꾸고 원래 있던 %20 은 그대로 둔다. 이렇게 풀어야 문서에 적힌 이름이 된다.
 * 없으면 미리보기처럼 주소로 본다: %20 을 빈칸으로 풀고, 뒤에 붙은 ?와 #을 뗀다.
 */
export function imageNames(source: string): string[] {
  const names = [source, source.replace(/[?#].*$/, '')].flatMap((name) => [
    name,
    name.replace(/(?:%[89a-f][\da-f])+/gi, decode),
    decode(name),
  ]);
  return [...new Set(names)];
}

/** 100%.png 처럼 주소로 풀 수 없는 것은 그대로 둔다 */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * image 줄의 경로를 호스트에 맡길 Markdown. 경로 해석과 보안 정책을 호스트가 적용한다.
 * 줄에 적은 경로는 Markdown 이 아니므로, 이름에 든 &amp; 가 & 로 풀리지 않게 한 번 더 바꿔 적는다.
 * 역슬래시로는 안 된다. Obsidian 은 역슬래시를 지운 뒤에 &amp; 를 푼다.
 * 웹 주소는 파일 이름이 아니라서 그대로 둔다. HTML 에서 복사한 주소의 &amp; 는 & 라는 뜻이다
 */
export function imageMarkdown(source: string): string {
  const path = source.replace(/[<>\n]/g, '');
  const web = /^https?:\/\//i.test(path);
  return `![](<${web ? path : path.replace(/&(?=#?[\da-z]+;)/gi, '&amp;')}>)`;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };

/** 그린 HTML 의 속성에서 읽은 경로를 문서에 적힌 글자로 되돌린다. markdown-it 이 바꾸는 네 글자만 본다 */
export function fromAttribute(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot);/g, (entity) => ENTITIES[entity]!);
}
