/**
 * 포장 명령이 부르는 도구를 [node 경로, [실행 파일(js), ...인자]] 꼴로 돌려준다.
 * 이름(npm, node_modules/.bin/vsce)으로 부르지 않는다. Windows 에서 그 이름은 npm.cmd 같은 파일이어서
 * 셸 없이는 실행되지 않는다. node 로 js 파일을 직접 부르면 운영체제와 PATH 에 상관없이 돈다.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export type Command = [string, string[]];

/** 지금 쓰는 npm. npm run 이 알려 주는 경로(npm_execpath)를 쓰고, 없으면 node 옆에 깔린 npm 을 찾는다 */
export function npmCommand(args: string[], env: NodeJS.ProcessEnv = process.env): Command {
  const home = dirname(process.execPath);
  const beside = join(home, 'npm'); // macOS, Linux: node 옆의 npm 은 npm-cli.js 로 가는 링크다(nvm, Homebrew, 공식 설치)
  const cli = [
    env.npm_execpath,
    join(home, 'node_modules', 'npm', 'bin', 'npm-cli.js'), // Windows 의 설치 모양
    existsSync(beside) ? realpathSync(beside) : undefined,
  ].find((path) => path !== undefined && basename(path) === 'npm-cli.js' && existsSync(path));
  if (cli === undefined) throw new Error('npm 을 찾지 못했다. npm run 으로 실행한다');
  return [process.execPath, [cli, ...args]];
}

/** 저장소에 설치된 vsce. 꾸러미가 밝힌 실행 파일을 쓴다 */
export function vsceCommand(root: string, args: string[]): Command {
  const dir = join(root, 'node_modules', '@vscode', 'vsce');
  const { bin } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { bin: { vsce: string } };
  return [process.execPath, [join(dir, bin.vsce), ...args]];
}
