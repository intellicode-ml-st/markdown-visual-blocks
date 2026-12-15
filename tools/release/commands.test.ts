import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { npmCommand, vsceCommand } from './commands.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
// 명령 이름으로 찾지 않는다. PATH 가 비어 있어도 돈다면, Windows 의 npm.cmd 처럼
// 셸 없이는 실행할 수 없는 파일을 거치지 않는다는 뜻이다
const run = ([command, args]: [string, string[]]) =>
  spawnSync(command, args, { env: { ...process.env, PATH: '' }, encoding: 'utf8' });

describe('포장 명령이 부르는 도구', () => {
  it('npm 은 node 로 npm 의 실행 파일(js)을 부른다', () => {
    const result = run(npmCommand(['--version']));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('npm run 밖에서 불러도(npm_execpath 없음) node 옆의 npm 을 찾는다', () => {
    const result = run(npmCommand(['--version'], {}));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('vsce 는 node 로 꾸러미의 실행 파일(js)을 부른다', () => {
    const result = run(vsceCommand(ROOT, ['--version']));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
