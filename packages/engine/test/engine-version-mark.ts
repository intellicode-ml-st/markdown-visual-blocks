import { ENGINE_VERSION } from '../src/index';

/**
 * 기대 결과(골든) 파일에서는 엔진의 판을 자리표시로 둔다. 판은 main 을 공개할 때마다 올라가므로, 그대로 두면 판만 바뀌어도
 * 기대 결과가 모두 바뀌어 정말 달라진 그림을 가린다. 지금의 ENGINE_VERSION 과 똑같을 때만 바꾸므로,
 * 판이 틀리게 적히면 기대 결과와 달라져 실패한다.
 */
export const ENGINE_VERSION_MARK = 'data-mdv-engine="(판)"';

export function markEngineVersion(svg: string): string {
  return svg.split(`data-mdv-engine="${ENGINE_VERSION}"`).join(ENGINE_VERSION_MARK);
}
