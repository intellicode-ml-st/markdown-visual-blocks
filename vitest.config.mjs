import { resolve } from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

// 커버리지는 `npm run coverage`로만 잰다. 기준(thresholds)은 걸지 않고 수치만 본다.
// 목표(브랜치 80%)의 대상은 엔진 패키지다 (implementation-plan.md 테스트 작성 원칙).
export default defineConfig({
  test: {
    // 작업용 git worktree와 로컬 리뷰 기록에는 검사 사본이 있다. 그 안의 검사까지 돌면 수가 몇 배가 되고 느려진다
    exclude: [...configDefaults.exclude, '.claude/**', '.review/**'],
    // 호스트 모듈은 호스트 안에서만 있다. 검사에서는 어댑터가 쓰는 만큼만 흉내 낸 가짜로 잇는다
    alias: {
      vscode: resolve(import.meta.dirname, 'packages/vscode/test/fake-vscode.ts'),
      obsidian: resolve(import.meta.dirname, 'packages/obsidian/test/fake-obsidian.ts'),
    },
    coverage: {
      provider: 'v8',
      include: [
        'packages/engine/src/**/*.ts',
        'packages/web/src/**/*.ts',
        'packages/markdown/src/**/*.ts',
        'packages/cli/src/**/*.ts',
        'packages/vscode/src/**/*.ts',
        'packages/obsidian/src/**/*.ts',
      ],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
