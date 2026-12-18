/**
 * 아키텍처 준수 검사. 규칙은 docs/architecture.md "Module 뷰 > 의존 규칙"의 직역이다.
 * 선언에 없는 규칙을 여기에 만들지 않는다. 규칙을 더하려면 먼저 architecture.md 에 선언한다.
 * import 그래프로 잡히는 범위만 옮겼다 (docs/implementation-plan.md 5절).
 */
const ENGINE = '^packages/engine/src/';
const WEB = '^packages/web/src/';
const VSCODE = '^packages/vscode/src/';
/** 명령줄 도구. 호스트 어댑터와 같은 층이다 (architecture.md "Phase 2에서 더해진 것: 문서 변환, 명령줄 도구") */
const CLI = '^packages/cli/src/';
/** 문서 공통부. Markdown 원문을 다루는, 호스트와 화면을 모르는 것들 */
const MARKDOWN = '^packages/markdown/src/';
/** Obsidian 어댑터 */
const OBSIDIAN = '^packages/obsidian/src/';
const STAGES = '^packages/engine/src/stages/';
/** 개발 도구. 제품에 싣지 않는다 (architecture.md "개발 도구로 더해진 것: 개발용 미리보기") */
const TOOLS = '^tools/';

module.exports = {
  forbidden: [
    {
      name: 'rule1-engine-knows-nothing-outside',
      comment: '의존 규칙 1: 핵심 엔진은 화면 공통부와 호스트 어댑터를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: ENGINE },
      to: { path: [WEB, MARKDOWN, VSCODE, OBSIDIAN, CLI] },
    },
    {
      name: 'rule2-web-does-not-know-adapters',
      comment: '의존 규칙 2: 화면 공통부는 호스트 어댑터를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: WEB },
      to: { path: [VSCODE, OBSIDIAN, CLI] },
    },
    {
      name: 'rule3-engine-only-through-entry',
      comment: '의존 규칙 3: 바깥은 엔진을 엔진 진입점(측정기 인터페이스 포함)으로만 쓴다',
      severity: 'error',
      from: { path: [WEB, MARKDOWN, VSCODE, OBSIDIAN, CLI] },
      to: { path: ENGINE, pathNot: '^packages/engine/src/index\\.ts$' },
    },
    {
      name: 'rule4-stages-do-not-know-each-other',
      comment: '의존 규칙 4: 파이프라인 단계들은 서로를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: '^packages/engine/src/stages/([^/]+)\\.ts$' },
      to: { path: STAGES, pathNot: '^packages/engine/src/stages/$1\\.ts$' },
    },
    {
      name: 'rule4-only-entry-calls-stages',
      comment: '의존 규칙 4: 엔진 진입점만 단계를 부른다',
      severity: 'error',
      from: { path: ENGINE, pathNot: [STAGES, '^packages/engine/src/index\\.ts$'] },
      to: { path: STAGES },
    },
    {
      name: 'rule5-stages-ask-the-registry-only',
      comment: '의존 규칙 5: 종류별 처리는 종류 정의에만 둔다. 단계는 등록부만 알고 개별 종류를 가져오지 않는다',
      severity: 'error',
      from: { path: STAGES },
      to: { path: '^packages/engine/src/kinds/', pathNot: '^packages/engine/src/kinds/registry\\.ts$' },
    },
    {
      name: 'rule2-markdown-does-not-know-screen-or-adapters',
      comment: '의존 규칙 2의 확장: 문서 공통부는 화면 공통부와 호스트 어댑터를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: MARKDOWN },
      to: { path: [WEB, VSCODE, OBSIDIAN, CLI] },
    },
    {
      name: 'rule6-adapters-do-not-know-each-other',
      comment: '의존 규칙 6의 확장: 호스트 어댑터와 명령줄 도구는 서로를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: '^packages/(vscode|obsidian|cli)/src/' },
      to: { path: '^packages/(vscode|obsidian|cli)/src/', pathNot: '^packages/$1/src/' },
    },
    {
      name: 'rule6-host-api-only-in-adapters',
      comment: '의존 규칙 6: 호스트의 기능을 직접 부르는 코드는 호스트 어댑터에만 둔다',
      severity: 'error',
      from: { pathNot: VSCODE },
      to: { path: '^vscode$' },
    },
    {
      name: 'rule6-obsidian-api-only-in-its-adapter',
      comment: '의존 규칙 6: Obsidian 의 기능을 부르는 코드는 Obsidian 어댑터에만 둔다',
      severity: 'error',
      from: { pathNot: OBSIDIAN },
      to: { path: '^obsidian$' },
    },
    {
      name: 'rule8-packages-do-not-know-tools',
      comment: '의존 규칙 8: 제품 패키지는 개발 도구를 가져다 쓰지 않는다',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: TOOLS },
    },
    {
      name: 'rule8-tools-engine-only-through-entry',
      comment: '의존 규칙 8: 개발 도구는 엔진을 엔진 진입점으로만 쓴다 (규칙 3과 같은 뜻)',
      severity: 'error',
      from: { path: TOOLS },
      to: { path: ENGINE, pathNot: '^packages/engine/src/index\\.ts$' },
    },
    {
      name: 'rule7-engine-has-no-file-access-or-runtime-deps',
      comment:
        '의존 규칙 7: 핵심 엔진은 파일 접근을 하지 않는다 (ADR-010). 실행 시 외부 의존성도 없다 (validation-report 기술 스택의 원칙)',
      severity: 'error',
      from: { path: ENGINE },
      to: { dependencyTypes: ['core', 'npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-bundled', 'npm-no-pkg'] },
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules'] },
    // 타입만 가져오는 의존도 그래프에 넣는다. 끄면 인터페이스 방향의 위반이 보이지 않는다
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
