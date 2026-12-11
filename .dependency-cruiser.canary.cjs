/**
 * 카나리아. 실제로 있는 의존을 일부러 금지해 검사가 발화하는지 확인한다.
 * 이 설정으로 돌린 검사는 반드시 실패해야 한다 (npm run arch:canary).
 */
const base = require('./.dependency-cruiser.cjs');

module.exports = {
  ...base,
  forbidden: [
    {
      name: 'canary-value-import',
      comment: '진입점은 해석 단계를 실제로 가져다 쓴다',
      severity: 'error',
      from: { path: '^packages/engine/src/index\\.ts$' },
      to: { path: '^packages/engine/src/stages/parse\\.ts$' },
    },
    {
      name: 'canary-type-only-import',
      comment: '배치 단계는 측정기 인터페이스를 타입으로만 가져온다',
      severity: 'error',
      from: { path: '^packages/engine/src/stages/layout\\.ts$' },
      to: { path: '^packages/engine/src/measurer\\.ts$' },
    },
    {
      name: 'canary-workspace-import',
      comment: '화면 공통부는 엔진 진입점을 패키지 이름으로 가져온다',
      severity: 'error',
      from: { path: '^packages/web/src/' },
      to: { path: '^packages/engine/src/index\\.ts$' },
    },
    {
      name: 'canary-tools-import',
      comment: '플레이그라운드는 화면 공통부를 실제로 가져다 쓴다. 개발 도구가 검사 범위에 들어 있는지 본다. main 에도 있는 도구를 겨냥한다',
      severity: 'error',
      from: { path: '^tools/guide/' },
      to: { path: '^packages/web/src/index\\.ts$' },
    },
  ],
};
