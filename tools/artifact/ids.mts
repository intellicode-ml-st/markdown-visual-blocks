/**
 * artifact 페이지의 이름들. 페이지를 합치는 쪽(Node)과 페이지에서 도는 앱(브라우저)이 함께 쓴다.
 * 브라우저 쪽 빌드가 이 파일을 태그 폴더로 복사해 묶으므로, 다른 파일을 가져오지 않는다.
 */

/** 주소 이름(#playground 등)이자 구역의 id. 맨 앞이 처음 보이는 쪽이다 */
export const PAGES = ['intro', 'playground', 'syntax', 'usage'] as const;
export type PageName = (typeof PAGES)[number];

/** 저장소 주소. 바닥의 소스 링크와 소개 쪽의 상대 링크가 쓴다 */
export const REPO_URL = 'https://github.com/intellicode-ml-st/markdown-visual-blocks';

/** 플레이그라운드 요소의 id */
export const IDS = {
  input: 'pg-input',
  output: 'pg-out',
  picker: 'pg-examples-list',
  examples: 'pg-examples',
  copy: 'pg-copy',
  convert: 'pg-convert',
  status: 'pg-status',
  result: 'pg-result',
  resultText: 'pg-result-text',
  resultCopy: 'pg-result-copy',
  /** 소개 첫 그림의 사례 목록(JSON, [{ name, steps }]) */
  heroCases: 'hero-cases',
} as const;

/** 입력을 기억하는 localStorage 열쇠. 저장소의 playground.html(mdv-playground)과 섞이지 않게 따로 둔다 */
export const STORE_KEY = 'mdv-artifact-playground';

/** 소개 쪽 단추의 data-act 값. 페이지를 합치는 쪽이 붙이고, 앱이 눌렀을 때 할 일을 고른다 */
export const ACT = {
  /** 그 틀의 예시를 플레이그라운드로 가져가 고쳐 본다 */
  open: 'open',
  /** 첫 그림의 원문을 펼치거나 접는다 */
  source: 'source',
  /** 첫 그림의 되풀이를 멈추거나 잇는다 */
  pause: 'pause',
  /** 첫 그림의 사례 하나로 건너뛴다 (data-case 에 번호) */
  case: 'case',
} as const;
