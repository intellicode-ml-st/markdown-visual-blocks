import { describe, expect, it } from 'vitest';
import { createOnce } from '../src/once';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('변환을 한 번에 하나만 돌리기', () => {
  it('도는 동안 들어온 요청은 버리지 않고, 끝난 뒤 최신 내용으로 한 번 더 돈다', async () => {
    const once = createOnce();
    let text = '처음';
    const saved: string[] = [];
    const firsts: boolean[] = [];
    const job = async (first: boolean): Promise<void> => {
      firsts.push(first);
      const seen = text;
      await wait(30);
      saved.push(seen);
    };
    const running = once('a.md', job);
    await wait(5);
    // 변환하는 동안 문서가 두 번 바뀌고 요청이 두 번 들어온다
    text = '둘째';
    void once('a.md', job);
    text = '셋째';
    void once('a.md', job);
    await running;
    // 다시 도는 것은 한 번이고, 마지막 내용을 본다
    expect(saved).toEqual(['처음', '셋째']);
    expect(firsts).toEqual([true, false]);
  });

  it('다른 일은 서로 막지 않는다', async () => {
    const once = createOnce();
    const order: string[] = [];
    await Promise.all([
      once('a.md', async () => {
        await wait(20);
        order.push('a');
      }),
      once('a.md#md', async () => {
        order.push('a#md');
      }),
    ]);
    expect(order).toEqual(['a#md', 'a']);
  });

  it('앞선 실행이 실패해도 다음 요청은 돈다', async () => {
    const once = createOnce();
    await expect(
      once('a.md', async () => {
        throw new Error('실패');
      }),
    ).rejects.toThrow('실패');
    let ran = false;
    await once('a.md', async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });
});
