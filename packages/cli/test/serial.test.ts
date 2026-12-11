import { describe, expect, it } from 'vitest';
import { serialRunner } from '../src/serial';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('--watch 의 실행 순서', () => {
  it('첫 실행이 늦게 끝나도 두 번째는 그 뒤에 시작하고 마지막 결과는 두 번째의 것이다', async () => {
    const enqueue = serialRunner();
    const log: string[] = [];
    let saved = '';
    const job = (name: string, ms: number) => async (): Promise<void> => {
      log.push(`${name} 시작`);
      await wait(ms);
      saved = name;
      log.push(`${name} 끝`);
    };
    const first = enqueue(job('첫째', 40));
    const second = enqueue(job('둘째', 1));
    await Promise.all([first, second]);
    expect(log).toEqual(['첫째 시작', '첫째 끝', '둘째 시작', '둘째 끝']);
    expect(saved).toBe('둘째');
  });

  it('앞선 실행이 예외로 끝나도 다음 실행은 돈다', async () => {
    const enqueue = serialRunner();
    const failing = enqueue(async () => {
      await wait(5);
      throw new Error('실패');
    });
    const next = enqueue(async () => '다음');
    await expect(failing).rejects.toThrow('실패');
    await expect(next).resolves.toBe('다음');
  });
});
