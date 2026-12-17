import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});
/** 가이드 원고 가운데 files 만 옮긴 임시 폴더 */
function guideWith(...files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'mdv-guide-'));
  dirs.push(dir);
  for (const file of files) copyFileSync(join(REPO, 'docs/guide', file), join(dir, file));
  return dir;
}
const buildGuide = (dir: string) =>
  spawnSync(process.execPath, ['tools/guide/build.mjs', dir], { cwd: REPO, encoding: 'utf8' });

describe('가이드 빌드', () => {
  it('원고가 다 있으면 세 쪽을 쓴다', () => {
    const dir = guideWith('syntax.md', 'usage.md');
    const run = buildGuide(dir);
    expect(run.status, run.stderr).toBe(0);
    const png = readFileSync(join(REPO, 'examples/assets/fig-a.png')).toString('base64');
    for (const file of ['syntax.html', 'playground.html']) {
      const html = readFileSync(join(dir, file), 'utf8');
      expect(html.includes('data:image/png;base64,' + png)).toBe(true);
      expect(html).toContain('image ../../examples/assets/fig-a.png');
    }
    expect(readdirSync(dir).sort()).toEqual([
      'playground.html',
      'syntax.html',
      'syntax.md',
      'usage.html',
      'usage.md',
    ]);
  }, 60000);

  it('세 쪽을 모두 만든 뒤에 쓰므로, 도중에 멈추면 아무 쪽도 쓰지 않는다', () => {
    // usage.md 가 없어서 syntax 쪽을 만든 다음에 멈춘다
    const dir = guideWith('syntax.md');
    const run = buildGuide(dir);
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/usage\.md/);
    expect(readdirSync(dir)).toEqual(['syntax.md']);
  }, 60000);
});
