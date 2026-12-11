/** 변환본의 자리: 문서 옆의 `이름_converted.html`. 원문은 건드리지 않는다 */
export function convertedPath(path: string): string {
  return `${path.replace(/\.[^./]+$/, '')}_converted.html`;
}
