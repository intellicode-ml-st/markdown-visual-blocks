import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/*.mjs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // 의존 규칙 7: 핵심 엔진은 화면 조작을 하지 않는다. import 그래프로 잡히지 않는 부분을 여기서 본다
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'navigator', 'localStorage', 'fetch', 'XMLHttpRequest', 'process', 'require'].map(
          (name) => ({ name, message: '핵심 엔진은 화면 조작과 파일 접근을 하지 않는다 (의존 규칙 7)' }),
        ),
      ],
    },
  },
);
