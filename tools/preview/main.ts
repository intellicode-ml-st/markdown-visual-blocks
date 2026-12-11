/**
 * 개발용 미리보기 (저장소의 개발 도구. 제품에 싣지 않는다).
 *   npm run preview -- 문서.md              지켜보기: 브라우저에서 보고, 저장하면 갱신한다
 *   npm run preview -- 문서.md --once 폴더   한 번 그려 폴더/이름.png 와 폴더/이름.json 을 남긴다
 * 종료 코드: 0 성공, 1 시간 안에 다 그리지 못함, 2 쓰임새 오류나 파일·브라우저 없음.
 * 여기서 제대로 보이는 것은 기능의 완료가 아니다. 대상 뷰어에서의 검증이 남는다 (ADR-027).
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { capture, findChrome } from './once';
import { startPreview } from './server';

export const USAGE = `사용법: npm run preview -- <문서.md> [--once <폴더>] [--timeout <초>]
  (기본)          지켜보기. 주소를 출력하고, 문서를 저장하면 화면을 갱신한다
  --once <폴더>   창 없이 한 번 그려 <폴더>/<이름>.png 와 <이름>.json 을 남기고 끝낸다
  --timeout <초>  --once 에서 기다리는 한도 (기본 20)`;

export interface Options {
  file: string;
  once?: string;
  timeoutMs: number;
}

/** 인자를 읽는다. 쓰임새가 틀리면 undefined */
export function parseArgs(args: readonly string[]): Options | undefined {
  let file: string | undefined;
  let once: string | undefined;
  let timeout = 20;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (arg === '--once' || arg === '--timeout') {
      const value = args[++i];
      if (value === undefined || value.startsWith('--')) return undefined;
      if (arg === '--once') once = value;
      else timeout = Number(value);
    } else if (arg.startsWith('--') || file !== undefined) return undefined;
    else file = arg;
  }
  if (file === undefined || !Number.isFinite(timeout) || timeout <= 0) return undefined;
  return { file: resolve(file), once: once === undefined ? undefined : resolve(once), timeoutMs: timeout * 1000 };
}

export async function main(args: readonly string[], script: string): Promise<number> {
  const options = parseArgs(args);
  if (!options) {
    console.error(USAGE);
    return 2;
  }
  if (!existsSync(options.file) || !statSync(options.file).isFile()) {
    console.error(`문서가 없다: ${options.file}`);
    return 2;
  }
  const preview = await startPreview(options.file, script);
  if (options.once === undefined) {
    console.log(`개발용 미리보기: ${preview.url}`);
    console.log('문서를 저장하면 갱신한다. 끝내려면 Ctrl+C');
    await new Promise<void>((stop) => process.once('SIGINT', () => stop()));
    await preview.close();
    return 0;
  }
  try {
    const chrome = findChrome();
    if (!chrome) {
      console.error('브라우저를 찾지 못했다. MDV_CHROME 에 Chrome 의 실행 파일 경로를 준다');
      return 2;
    }
    const { result, png } = await capture(chrome, `${preview.url}?once`, options.timeoutMs);
    mkdirSync(options.once, { recursive: true });
    const name = basename(options.file, extname(options.file));
    writeFileSync(join(options.once, `${name}.json`), JSON.stringify(result, null, 2) + '\n');
    if (png) writeFileSync(join(options.once, `${name}.png`), png);
    console.log(
      `${name}: 블록 ${result.blocks}, 그림 ${result.figures}, 경고 ${result.warnings.length}, 예외 ${result.errors.length}` +
        (result.done ? '' : ' (다 그리지 못함)'),
    );
    return result.done ? 0 : 1;
  } catch (error) {
    // 브라우저가 뜨지 않거나 연결이 끊긴 것도 그리지 못한 것이다. 성공으로 읽히지 않게 한다
    console.error(`그리지 못했다: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    await preview.close();
  }
}
