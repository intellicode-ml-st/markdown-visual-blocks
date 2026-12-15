/**
 * 우리 코드의 고지. 결과물 맨 앞에 이름, 판, 라이선스, 그 판의 소스 주소를 한 줄로 적고, 라이선스 사본을
 * 따로 줄 수 없는 결과물에는 GPL 전문을 주석으로 넣는다.
 *
 * GPL 은 실행 형태로 나누어 줄 때 라이선스 사본을 함께 주고(4조), 받는 사람이 그 판의 소스를 얻을 수 있게
 * 하라고(6조) 요구한다. Obsidian 은 플러그인을 설치할 때 main.js 와 manifest.json 만 받아 가므로, 옆에 둔
 * LICENSE 파일은 받는 사람에게 닿지 않는다. 그래서 Obsidian 결과물에는 전문을 넣는다. VS Code 확장과 명령줄
 * 꾸러미는 묶음 안의 LICENSE 파일로 준다.
 *
 * 제품의 빌드 스크립트(packages/*\/esbuild.mjs)가 쓰므로 packages/ 에 둔다(의존 규칙 8: 제품은 개발 도구를 쓰지
 * 않는다). Node 가 형식 표시를 지우고 바로 실행하므로, 지울 수 있는 TypeScript 문법만 쓴다.
 */
import { readFileSync } from 'node:fs';

export const REPO_URL = 'https://github.com/intellicode-ml-st/markdown-visual-blocks';
const PRODUCT = 'MD Visual Block';
const LICENSE_ID = 'GPL-3.0-only';

/** 결과물 맨 앞에 둘 한 줄 주석. 소스 주소는 판 번호 태그를 가리킨다 */
export function sourceBanner(version: string): string {
  return `/*! ${PRODUCT} ${version} | ${LICENSE_ID} | 소스: ${REPO_URL}/tree/${version} */`;
}

/** 저장소 LICENSE 의 전문을 담은 주석 */
export function licenseComment(): string {
  const text = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8').trimEnd();
  if (text.includes('*/')) throw new Error('LICENSE 에 주석을 닫는 글자(*/)가 있어 주석으로 넣을 수 없다');
  return `/*!\n라이선스 전문 (${LICENSE_ID}). 이 파일은 아래 라이선스를 따른다.\n\n${text}\n*/`;
}
