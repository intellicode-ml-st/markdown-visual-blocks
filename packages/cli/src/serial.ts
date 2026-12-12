/**
 * 실행을 한 줄로 세운다. 앞선 실행이 끝난 뒤에 다음 실행을 시작한다.
 * 앞선 실행이 예외로 끝나도 다음 실행은 돈다. 돌려주는 약속은 그 실행이 끝나면 풀린다(예외는 그대로 전한다).
 */
export function serialRunner(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task, task);
    tail = result.catch(() => undefined);
    return result;
  };
}
