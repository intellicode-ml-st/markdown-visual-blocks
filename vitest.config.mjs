import { configDefaults, defineConfig } from 'vitest/config';

// 커버리지는 `npm run coverage`로만 잰다. 기준(thresholds)은 걸지 않고 수치만 본다.
// 목표(브랜치 80%)의 대상은 엔진 패키지다 (implementation-plan.md 테스트 작성 원칙).
export default defineConfig({
  test: {
    // 작업용 git worktree(.claude/worktrees)는 저장소 사본이다. 그 안의 검사까지 돌면 수가 몇 배가 되고 느려진다
    exclude: [...configDefaults.exclude, '.claude/**'],
    coverage: {
      provider: 'v8',
      include: [
        'packages/engine/src/**/*.ts',
        'packages/web/src/**/*.ts',
        'packages/markdown/src/**/*.ts',
        'packages/cli/src/**/*.ts',
      ],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
