/**
 * 문서별 최신 변환. 같은 일(key)은 한 번에 하나만 돌린다.
 * 도는 동안 들어온 요청은 기다리는 실행 하나로 모은다. 기다리는 실행은 앞의 실행이 끝난 뒤에 시작하므로
 * 그때의 최신 내용을 읽고, 그래서 마지막에 끝나는 실행이 언제나 마지막 내용을 따른다.
 * 기다리는 실행에 합류한 요청은 모두 그 실행의 결과(또는 실패)를 받는다. 앞의 실행이 실패해도 기다리는 실행은 돈다.
 * 호스트를 모르는 작은 함수라서 두 어댑터가 함께 쓴다
 */
export type LatestRunner = <T>(key: string, job: () => Promise<T>) => Promise<T>;

interface Waiting {
  job: () => Promise<unknown>;
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

export function createLatestRunner(): LatestRunner {
  /** 도는 중인 일. 값은 그 뒤에 기다리는 실행 (없으면 undefined) */
  const lanes = new Map<string, Waiting | undefined>();

  const waiting = (job: () => Promise<unknown>): Waiting => {
    let resolve!: (value: unknown) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { job, promise, resolve, reject };
  };

  const start = (key: string, run: Waiting): void => {
    lanes.set(key, undefined);
    void Promise.resolve()
      .then(run.job)
      .then(run.resolve, run.reject)
      .finally(() => {
        const next = lanes.get(key);
        if (next) start(key, next);
        else lanes.delete(key);
      });
  };

  return <T>(key: string, job: () => Promise<T>): Promise<T> => {
    if (!lanes.has(key)) {
      const run = waiting(job);
      start(key, run);
      return run.promise as Promise<T>;
    }
    const next = lanes.get(key);
    if (next) {
      // 이미 기다리는 실행이 있으면 합류한다. 할 일은 가장 나중에 들어온 것으로 바꾼다
      next.job = job;
      return next.promise as Promise<T>;
    }
    const run = waiting(job);
    lanes.set(key, run);
    return run.promise as Promise<T>;
  };
}
