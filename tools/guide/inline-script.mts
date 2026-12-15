/**
 * HTML 의 script 요소 안에 그대로 넣을 글로 바꾼다.
 *
 * HTML 은 script 안의 글을 JavaScript 로 읽지 않고 아래 꼴만 찾는다. 주석이나 문자열 안에 있어도 마찬가지다.
 * - `</script`: 대소문자와 상관없이 스크립트를 닫는다.
 * - `<!--` 다음의 `<script`: 그 뒤의 `</script>` 가 스크립트를 닫지 못하게 한다(표준의 "double escaped" 상태).
 * 라이선스 전문처럼 esbuild 를 거치지 않은 글도 들어오므로, 이 꼴들의 `<` 를 `\x3C` 로 바꾼다.
 *
 * `\x3C` 는 문자열, 태그 없는 템플릿, 정규식(u 플래그 포함)에서 `<` 와 같고, 주석에서는 글자 그대로 남는다.
 * `\/` 나 `<\!` 는 쓰지 않는다. `\!` 는 u 플래그 정규식에서 문법 오류이고, `<\script` 는 정규식에서 공백(`\s`)이 된다.
 * 태그 템플릿의 raw 값과 정규식의 source 글자는 달라진다. 지금 번들에서 바뀌는 곳은 markdown-it 의 `<!--`
 * 네 곳(문자열, 정규식, 태그 없는 템플릿)뿐이다. JSON 은 `\x3C` 를 모르므로 JSON 에는 이 함수를 쓰지 않는다.
 *
 * 가이드 빌드(build.mjs)가 Node 로 바로 실행하므로 지울 수 있는 TypeScript 문법만 쓴다.
 */
export const inlineScript = (text: string): string => text.replace(/<(?=!--|\/?script)/gi, '\\x3C');
