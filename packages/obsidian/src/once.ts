/**
 * 같은 일은 한 번에 하나만 돌린다. 도는 동안 들어온 요청은 버리지 않고 표시만 남겼다가,
 * 끝난 뒤 최신 내용으로 한 번 더 돌린다. 그래야 편집을 멈춘 뒤의 변환본이 마지막 내용을 따른다.
 * 요청이 여러 번 들어와도 다시 도는 것은 한 번이다. job 의 first: 이번 실행이 처음 요청인가
 */
export function createOnce(): (key: string, job: (first: boolean) => Promise<void>) => Promise<void> {
  const running = new Set<string>();
  const again = new Set<string>();
  return async (key, job) => {
    if (running.has(key)) {
      again.add(key);
      return;
    }
    running.add(key);
    try {
      let first = true;
      do {
        again.delete(key);
        await job(first);
        first = false;
      } while (again.has(key));
    } finally {
      running.delete(key);
    }
  };
}
