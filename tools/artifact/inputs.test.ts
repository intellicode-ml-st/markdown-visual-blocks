import { describe, expect, it } from 'vitest';
import { outsideInputs } from './inputs.mts';

const WORK = '/tmp/mdv-artifact-x';
const metafile = (...inputs: string[]) => ({
  outputs: { 'out.js': { inputs: Object.fromEntries(inputs.map((input) => [input, { bytesInOutput: 1 }])) } },
});

describe('묶인 입력 검사', () => {
  it('태그 폴더 안의 코드와 꾸러미만 묶였으면 통과한다', () => {
    expect(
      outsideInputs(metafile('packages/web/src/index.ts', 'node_modules/markdown-it/index.mjs'), WORK),
    ).toEqual([]);
  });

  it('태그 폴더 밖의 파일(dev 체크아웃 등)을 모두 찾는다', () => {
    expect(
      outsideInputs(
        metafile('/elsewhere/x.ts', 'tools/artifact/app.ts', '../dev/packages/engine/src/index.ts'),
        WORK,
      ),
    ).toEqual(['../dev/packages/engine/src/index.ts', '/elsewhere/x.ts']);
  });

  it('이름이 ..으로 시작하는 폴더는 밖이 아니다', () => {
    expect(outsideInputs(metafile('..cache/x.js'), WORK)).toEqual([]);
  });

  it('빌드가 뺀 파일 자리((disabled):)는 보지 않는다', () => {
    expect(outsideInputs(metafile('(disabled):fs'), WORK)).toEqual([]);
  });
});
