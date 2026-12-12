import { describe, expect, it } from 'vitest';
import { createLatestRunner } from '../src/latest';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('문서별 최신 변환', () => {
  it('도는 동안 들어온 요청은 실행 하나로 모이고, 그 실행은 끝난 뒤의 최신 내용을 읽는다', async () => {
    const run = createLatestRunner();
    let text = '처음';
    const saved: string[] = [];
    const job = async (): Promise<string> => {
      const seen = text;
      await wait(20);
      saved.push(seen);
      return seen;
    };
    const first = run('a.md', job);
    await wait(5);
    text = '둘째';
    const second = run('a.md', job);
    text = '셋째';
    const third = run('a.md', job);
    // 첫 실행은 처음 내용, 기다리던 두 요청은 같은 실행 하나의 결과(마지막 내용)를 받는다
    expect(await Promise.all([first, second, third])).toEqual(['처음', '셋째', '셋째']);
    expect(saved).toEqual(['처음', '셋째']);
  });

  it('먼저 시작한 실행이 늦게 끝나도 나중 결과를 덮어쓰지 않는다', async () => {
    const run = createLatestRunner();
    let file = '';
    const write = (value: string, ms: number) => async (): Promise<void> => {
      await wait(ms);
      file = value;
    };
    // 먼저 들어온 요청이 더 오래 걸린다
    const slow = run('a.md', write('예전', 30));
    const fast = run('a.md', write('최신', 1));
    await Promise.all([slow, fast]);
    expect(file).toBe('최신');
  });

  it('합류한 요청도 결과를 받는다. 명령을 실행한 쪽이 안내를 띄울 수 있다', async () => {
    const run = createLatestRunner();
    void run('a.md', () => wait(10));
    const auto = run('a.md', async () => '자동');
    const command = run('a.md', async () => '명령');
    expect(await auto).toBe('명령');
    expect(await command).toBe('명령');
  });

  it('다른 일은 서로 막지 않는다', async () => {
    const run = createLatestRunner();
    const order: string[] = [];
    await Promise.all([
      run('a.md', async () => {
        await wait(20);
        order.push('a');
      }),
      run('a.md#md', async () => {
        order.push('a#md');
      }),
    ]);
    expect(order).toEqual(['a#md', 'a']);
  });

  it('앞의 실행이 실패해도 기다리던 실행은 돌고, 실패는 그 실행을 부른 쪽만 받는다', async () => {
    const run = createLatestRunner();
    const failed = run('a.md', async () => {
      await wait(10);
      throw new Error('실패');
    });
    const next = run('a.md', async () => '다음');
    await expect(failed).rejects.toThrow('실패');
    expect(await next).toBe('다음');
  });

  it('일이 곧바로 예외를 던져도 실패로 받는다', async () => {
    const run = createLatestRunner();
    await expect(
      run('a.md', () => {
        throw new Error('곧바로');
      }),
    ).rejects.toThrow('곧바로');
    expect(await run('a.md', async () => 1)).toBe(1);
  });
});
