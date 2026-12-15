/**
 * HTML 의 script 요소 안에 그대로 넣을 글로 바꾼다.
 *
 * HTML 은 script 안에서도 `</script` 를 대소문자와 상관없이 닫는 태그로 읽는다. 주석이나 문자열 안에 있어도
 * 마찬가지다. 라이선스 전문처럼 esbuild 를 거치지 않은 글이 들어오므로, 어떤 꼴이든 `<\/` 로 바꾼다.
 * JavaScript 에서 `\/` 는 문자열, 정규식, 주석 어디서나 `/` 와 같다.
 * 가이드 빌드(build.mjs)가 Node 로 바로 실행하므로 지울 수 있는 TypeScript 문법만 쓴다.
 */
export const inlineScript = (text: string): string => text.replace(/<\/(script)/gi, '<\\/$1');
