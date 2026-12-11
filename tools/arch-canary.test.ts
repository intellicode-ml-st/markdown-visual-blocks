import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const run = (config?: string): number | null =>
  spawnSync(process.execPath, ['tools/arch-canary.mjs', ...(config ? [config] : [])], { encoding: 'utf8' })
    .status;

describe('카나리아 검사의 종료 코드', () => {
  it('선언한 카나리아가 모두 발화하면 0', () => {
    expect(run()).toBe(0);
  }, 60000);

  it('발화하지 않으면 1: 카나리아가 없는 설정', () => {
    expect(run('.dependency-cruiser.cjs')).toBe(1);
  }, 60000);

  it('발화하지 않으면 1: 실제로 없는 의존을 금지한 카나리아', () => {
    expect(run('.dependency-cruiser.canary-silent.cjs')).toBe(1);
  }, 60000);

  it('검사 도구를 돌리지 못하면 2', () => {
    expect(run('tools/없는-설정.cjs')).toBe(2);
  }, 60000);
});
