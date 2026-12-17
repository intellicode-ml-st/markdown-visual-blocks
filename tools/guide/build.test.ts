import { Window } from 'happy-dom';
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
  it('세 쪽을 만들고 플레이그라운드의 그림 예제를 선택하면 출력에만 내장 PNG를 쓴다', async () => {
    const dir = guideWith('syntax.md', 'usage.md');
    const run = buildGuide(dir);
    expect(run.status, run.stderr).toBe(0);
    const png = readFileSync(join(REPO, 'examples/assets/fig-a.png')).toString('base64');
    for (const file of ['syntax.html', 'playground.html']) {
      const html = readFileSync(join(dir, file), 'utf8');
      expect(html.includes('data:image/png;base64,' + png)).toBe(true);
      expect(html).toContain('image ../../examples/assets/fig-a.png');
    }
    const window = new Window();
    try {
      const doc = window.document;
      doc.documentElement.innerHTML = readFileSync(join(dir, 'playground.html'), 'utf8');
      const script = Array.from(doc.querySelectorAll('script')).find((s) =>
        s.textContent.includes('pg-input'),
      );
      window.eval(script!.textContent);
      const examples = JSON.parse(doc.getElementById('pg-examples')!.textContent) as { source: string }[];
      const index = examples.findIndex((e) => e.source.includes('image ../../examples/assets/fig-a.png'));
      expect(index).toBeGreaterThanOrEqual(0);
      const picker = doc.getElementById('pg-examples-list');
      const input = doc.getElementById('pg-input');
      if (!(picker instanceof window.HTMLSelectElement && input instanceof window.HTMLTextAreaElement))
        throw new Error('예제 목록이나 입력 칸을 찾을 수 없습니다.');
      picker.value = String(index);
      picker.dispatchEvent(new window.Event('change'));
      expect(input.value).toBe(examples[index]!.source);
      const images = doc.querySelectorAll('#pg-out img');
      expect(images.length).toBeGreaterThan(0);
      for (const image of images) expect(image.getAttribute('src')).toBe('data:image/png;base64,' + png);
    } finally {
      await window.happyDOM.close();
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
