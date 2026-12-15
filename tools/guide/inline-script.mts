/**
 * HTML 의 script 요소 안에 그대로 넣을 글로 바꾼다.
 *
 * HTML 은 script 안의 글을 JavaScript 로 읽지 않고 아래 꼴만 찾는다. 주석이나 문자열 안에 있어도 마찬가지다.
 * - `</script`: 대소문자와 상관없이 스크립트를 닫는다.
 * - `<!--`: "escaped" 상태를 연다. 그 안에서 `<script` 가 오면 "double escaped" 상태가 되어, 뒤의 `</script>` 가
 *   스크립트를 닫지 못한다. double escaped 는 escaped 안에서만 들어가므로 `<!--` 만 막으면 된다.
 * 라이선스 전문처럼 esbuild 를 거치지 않은 글도 들어오므로, 이 두 꼴의 `<` 를 `\x3C` 로 바꾼다.
 *
 * 바꾸는 곳은 늘 글 자리(문자열, 템플릿, 정규식, 주석)다. esbuild 는 이 두 꼴을 코드 자리에 내놓지 않는다
 * (`a<! --b`, `1< /script/` 처럼 띄어 쓴다). `<script` 는 바꾸지 않는다. 압축된 비교식 `1<scriptLimit` 처럼
 * 코드 자리에도 나오기 때문이다.
 * `\x3C` 는 문자열, 태그 없는 템플릿, 정규식(u 플래그 포함)에서 `<` 와 같고, 주석에서는 글자 그대로 남는다.
 * `<\!` 는 u 플래그 정규식에서 문법 오류라 쓰지 않는다. 태그 템플릿의 raw 값과 정규식의 source 글자는
 * 달라진다. 지금 번들에서 바뀌는 곳은 markdown-it 의 `<!--` 네 곳(문자열, 정규식, 태그 없는 템플릿)뿐이다.
 * JSON 은 `\x3C` 를 모르므로 JSON 에는 이 함수를 쓰지 않는다.
 *
 * 가이드 빌드(build.mjs)가 Node 로 바로 실행하므로 지울 수 있는 TypeScript 문법만 쓴다.
 */
export const inlineScript = (text: string): string => text.replace(/<(?=!--|\/script)/gi, '\\x3C');
