import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { projectVersion, readVersions } from './release/versions.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const release = (...args: string[]) =>
  spawnSync(process.execPath, ['tools/release.mjs', ...args], { cwd: REPO, encoding: 'utf8' });

// 판을 바꾸기 전에 멈추는 경우만 본다. 바꾸고 검사까지 도는 길은 실제 판 올리기에서 확인한다
describe('판 올리기 명령이 아무것도 바꾸지 않고 멈추는 경우', () => {
  it.each<[string, string[], RegExp]>([
    ['판을 주지 않음', [], /판/],
    ['앞에 v 를 붙임', ['v0.1.0'], /v 를 붙이지 않는다/],
    ['꼴이 틀림', ['0.1'], /판 꼴/],
    ['지금 판과 같음', [projectVersion(REPO)], /지금 판/],
    ['지금 판보다 낮음', ['0.0.0'], /지금 판/],
  ])('%s', (_, args, message) => {
    const before = readVersions(REPO);
    const result = release(...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(message);
    expect(readVersions(REPO)).toEqual(before);
  });
});
