/** 카나리아 검사의 검사에 쓴다. 실제로 없는 의존을 금지하므로 발화하지 않는다 */
module.exports = {
  ...require('./.dependency-cruiser.cjs'),
  forbidden: [
    {
      name: 'canary-never-fires',
      severity: 'error',
      from: { path: '^packages/engine/src/' },
      to: { path: '^packages/web/src/' },
    },
  ],
};
