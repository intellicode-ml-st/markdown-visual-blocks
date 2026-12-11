/**
 * 개발용 미리보기의 서버가 내줄 파일의 경로를 정한다.
 * 문서의 폴더 아래만 내준다. 받은 문서의 이미지 경로가 위 폴더를 가리켜도 따라가지 않는다 (R017).
 */
import { realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';

/** 요청한 경로가 root 아래의 실제 파일을 가리키면 그 경로를, 아니면 undefined 를 돌려준다 */
export function resolveInside(root: string, requested: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    return undefined;
  }
  if (decoded.includes('\0')) return undefined;
  const base = realpathSync(root);
  const target = resolve(base, '.' + sep + decoded.replace(/^[/\\]+/, ''));
  let real: string;
  try {
    // 폴더 안의 링크가 밖을 가리키는 경우까지 막으려고 실제 경로로 견준다
    real = realpathSync(target);
  } catch {
    return undefined;
  }
  return real.startsWith(base + sep) ? real : undefined;
}

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

/** 내줄 수 있는 종류면 그 형식을 돌려준다. 이미지 말고는 내주지 않는다 */
export function contentType(path: string): string | undefined {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? undefined : TYPES[path.slice(dot).toLowerCase()];
}
