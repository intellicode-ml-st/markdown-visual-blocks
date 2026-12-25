/**
 * mdv check 의 판정. 문서의 글을 받아 보일 줄과 실패 여부를 돌려준다.
 * 파일을 읽고 쓰지 않는다. 파일과 종료 코드는 main.ts 가 맡는다.
 *
 * convert 의 경고를 쓰지 않는 까닭: 변환은 그림을 파일에 담는 일이라, 미리보기에서 잘 보이는 웹 이미지와
 * md 서식도 "담지 못함"이라고 경고한다. 검사는 편집기의 밑줄과 같은 진단(diagnose)으로 미리보기 기준을 따른다.
 */
import { formatWarning, type ImageTable } from '@mdv/engine';
import { diagnose, findBlocks } from '@mdv/markdown';
import { imagePaths } from './convert';

export interface CheckResult {
  /** 보일 줄들. 마지막 줄은 요약이다 */
  lines: string[];
  /** 전용 블록의 수 */
  blocks: number;
  /** 고쳐야 할 것이 있는가. 경고도 실패다. 연결선이 통째로 빠지는 것도 등급은 경고다 */
  failed: boolean;
}

/** 문서에서 고칠 수 없는 알림. 단독 파일은 md 서식을 그리지 못한다. 보이기만 하고 실패로 세지 않는다 */
const NOTES = new Set(['MDV5004']);

/**
 * 파일이 있는지 볼 이미지. 주소(https:, data:, //)와, 기준 폴더를 알 수 없는 / 로 시작하는 경로는 뺀다.
 * 콜론 앞이 한 글자면 주소가 아니라 드라이브다(C:/그림.png)
 * $이름 은 정의 블록의 아직 채우지 않은 자리다. 채운 경로는 부르는 블록에서 따로 나온다
 */
export function localImages(text: string): string[] {
  return imagePaths(text).filter((path) => !/^([/$]|[a-z][a-z\d+.-]+:)/i.test(path));
}

/**
 * 문서의 이미지 표. 없는 것만 담는다. exists: 문서에서 본 상대 경로에 파일이 있는가.
 * 단독 파일에는 쓰지 않는다. 단독 파일은 있는 이미지까지 담은 변환용 표를 쓴다
 */
export function missingImages(text: string, exists: (path: string) => boolean): ImageTable {
  return Object.fromEntries(
    localImages(text)
      .filter((path) => !exists(path))
      .map((path) => [path, null]),
  );
}

export function checkText(text: string, single = false, images?: ImageTable): CheckResult {
  const blocks = single ? 1 : findBlocks(text).length;
  if (blocks === 0) return { lines: ['전용 블록이 없음.'], blocks, failed: false };

  const count = { 오류: 0, 경고: 0, 참고: 0 };
  const lines = diagnose(text, single, images).map((found) => {
    const line = formatWarning({ ...found, severity: found.fatal ? 'fatal' : 'recoverable' });
    const note = NOTES.has(found.ref);
    count[note ? '참고' : found.fatal ? '오류' : '경고']++;
    return note ? line.replace(/^경고/, '참고') : line;
  });
  lines.push(
    `전용 블록 ${blocks}개, 오류 ${count.오류}건, 경고 ${count.경고}건` +
      (count.참고 ? `, 참고 ${count.참고}건` : ''),
  );
  return { lines, blocks, failed: count.오류 + count.경고 > 0 };
}
