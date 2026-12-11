/**
 * 개발용 미리보기가 실제 브라우저에서 도는지 확인한다. Chrome 이 있어야 해서 npm run check 에는 넣지 않는다.
 * 실행: npm run preview:check
 * 종료 코드: 0 모두 통과, 1 어긋난 것이 있음.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = mkdtempSync(join(tmpdir(), 'mdv-preview-check-'));
const run = (...args) =>
  spawnSync(process.execPath, [join(root, 'tools/preview/run.mjs'), ...args], { cwd: root, encoding: 'utf8' });
const failures = [];
const expect = (name, actual, wanted) => {
  if (JSON.stringify(actual) !== JSON.stringify(wanted))
    failures.push(`${name}: ${JSON.stringify(actual)} (기대: ${JSON.stringify(wanted)})`);
};

try {
  // 예제마다 [블록 수, 그림 수]. 09 는 설정 블록 하나가 그림이 아니다
  const cases = { '01-flow': [3, 3], '04-image-text': [2, 2], '06-table-rich': [2, 2], '09-config': [4, 3] };
  for (const [name, [blocks, figures]] of Object.entries(cases)) {
    const done = run(`examples/${name}.md`, '--once', out);
    expect(`${name} 종료 코드`, done.status, 0);
    if (done.status !== 0) continue;
    const result = JSON.parse(readFileSync(join(out, `${name}.json`), 'utf8'));
    expect(`${name} 결과`, [result.done, result.blocks, result.figures, result.warnings.length, result.errors], [true, blocks, figures, 0, []]);
    expect(`${name} 캡처`, existsSync(join(out, `${name}.png`)), true);
  }
  // 못 읽는 이미지는 경고로 드러난다
  writeFileSync(join(out, 'broken.md'), '```mdv\nimage ./none.png\n```\n');
  const broken = run(join(out, 'broken.md'), '--once', out);
  expect('없는 이미지 종료 코드', broken.status, 0);
  if (broken.status === 0)
    expect('없는 이미지 경고', JSON.parse(readFileSync(join(out, 'broken.json'), 'utf8')).warnings.map((w) => w.ref), ['MDV5005']);
  // 시간 안에 그리지 못하면 성공으로 끝나지 않는다 (R018)
  expect('시간 초과 종료 코드', run('examples/01-flow.md', '--once', out, '--timeout', '0.001').status, 1);
  expect('쓰임새 오류 종료 코드', run().status, 2);
} finally {
  rmSync(out, { recursive: true, force: true });
}
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('개발용 미리보기 확인 통과');
