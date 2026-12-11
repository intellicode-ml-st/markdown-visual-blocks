/**
 * 카나리아. 아키텍처 준수 검사가 위반을 실제로 잡는지 확인한다.
 * 실제로 있는 의존을 일부러 금지한 설정으로 검사를 돌려, 선언한 카나리아가 하나도 빠짐없이 발화해야 통과다.
 *
 * 종료 코드: 0 모두 발화, 1 발화하지 않은 것이 있음(검사를 믿을 수 없다), 2 검사 도구를 돌리지 못함.
 * 실행: node tools/arch-canary.mjs [설정 파일]   (기본: .dependency-cruiser.canary.cjs)
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = resolve(root, process.argv[2] ?? '.dependency-cruiser.canary.cjs');
const SOURCES = [
  'packages/engine/src',
  'packages/web/src',
  'packages/markdown/src',
  'packages/vscode/src',
  'packages/obsidian/src',
  'packages/cli/src',
  'tools',
];

const fail = (code, message) => {
  console.error(message);
  process.exit(code);
};

let expected;
try {
  expected = createRequire(import.meta.url)(config)
    .forbidden.map((rule) => rule.name)
    .filter((name) => name.startsWith('canary-'));
} catch (error) {
  fail(2, `카나리아 설정을 읽지 못했다: ${config}\n${error instanceof Error ? error.message : error}`);
}
if (expected.length === 0) fail(1, `설정에 카나리아(canary-로 시작하는 규칙)가 없다: ${config}`);

const run = spawnSync(
  process.execPath,
  [
    join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs'),
    '--config',
    config,
    '--output-type',
    'json',
    '--',
    ...SOURCES,
  ],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
let violations;
try {
  if (run.error) throw run.error;
  violations = JSON.parse(run.stdout).summary.violations;
  if (!Array.isArray(violations)) throw new Error('결과에 위반 목록이 없다');
} catch (error) {
  fail(
    2,
    `검사 도구를 돌리지 못했다 (종료 코드 ${run.status}).\n${error instanceof Error ? error.message : error}\n${run.stderr ?? ''}`,
  );
}

const fired = new Set(violations.map((violation) => violation.rule.name));
const silent = expected.filter((name) => !fired.has(name));
if (silent.length > 0) {
  fail(1, `카나리아가 발화하지 않았다: ${silent.join(', ')}. 검사를 믿을 수 없다.`);
}
console.log(`카나리아 발화 확인 (${expected.length}개: ${expected.join(', ')})`);
