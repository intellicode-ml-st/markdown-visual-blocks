import { Window } from 'happy-dom';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
// 멈추지 않는 빌드가 시험을 붙잡지 않게 시간을 건다
const buildGuide = (dir: string) =>
  spawnSync(process.execPath, ['tools/guide/build.mjs', dir], {
    cwd: REPO,
    encoding: 'utf8',
    timeout: 45000,
  });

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

  // PR #51 리뷰 6: 문법 가이드의 두 예제가 정의 블록 없이 열려 MDV4006 으로 그려지지 않았다.
  // 예제 목록과 가이드 쪽의 '직접 고쳐 보기'가 같은 원문(정의 블록과 함께 연 문서)을 연다
  it('다른 블록의 정의를 쓰는 예제는 예제 목록과 가이드 쪽 링크 모두 정의 블록과 함께 연다', () => {
    const dir = guideWith('syntax.md', 'usage.md');
    const run = buildGuide(dir);
    expect(run.status, run.stderr).toBe(0);
    const json = (file: string, id: string): unknown => {
      const page = readFileSync(join(dir, file), 'utf8');
      const found = new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`, 's').exec(page);
      return JSON.parse(found?.[1] ?? 'null');
    };
    const examples = json('playground.html', 'pg-examples') as { label: string; source: string }[];
    const opened = json('syntax.html', 'mdv-opened') as Record<string, string>;
    for (const [label, name] of [
      ['여러 블록에서 같은 양식 쓰기 (2)', '회의록'],
      ['정의 블록 숨기기: hide (2)', '명함'],
    ]) {
      const example = examples.find((e) => e.label === label);
      expect(example?.source, label).toContain(`define ${name}`);
      expect(Object.values(opened), label).toContain(example?.source);
    }
  }, 60000);

  // #46: 닫는 울타리를 빠뜨린 원고에서 같은 블록을 끝없이 다시 읽었다
  it('원고의 mdv 울타리가 닫히지 않아도 빌드가 끝나고, 문서 끝까지를 예제로 모은다', () => {
    const dir = guideWith('usage.md');
    writeFileSync(join(dir, 'syntax.md'), '# 문법\n\n## 끝나지 않는 예\n\n```mdv\nbox 닫지 않음\n');
    const run = buildGuide(dir);
    expect(run.signal, '빌드가 시간 안에 끝나지 않았다').toBeNull();
    expect(run.status, run.stderr).toBe(0);
    const page = readFileSync(join(dir, 'playground.html'), 'utf8');
    const json = /<script type="application\/json" id="pg-examples">(.*?)<\/script>/s.exec(page)?.[1] ?? '[]';
    expect(JSON.parse(json)[0]).toEqual({ label: '끝나지 않는 예', source: 'box 닫지 않음' });
  }, 60000);

  // #43, PR #51 리뷰 3: 플레이그라운드 막대의 탭 규칙(.pg-bar .pages a)이 현재 탭 규칙(.pages a.on)과 우선순위가
  // 같고 뒤에 있어, 현재 탭 글자가 주황 바탕 위에서 잉크색이 됐다. 색 값 대조(style-sync)로는 어느 규칙이 이기는지
  // 알 수 없으므로 실제로 만든 두 쪽의 계산된 색을 본다
  it('플레이그라운드의 현재 탭 글자색은 밝은 화면과 어두운 화면 모두 가이드 쪽 현재 탭과 같은 --on-warm 이다', async () => {
    const dir = guideWith('syntax.md', 'usage.md');
    const run = buildGuide(dir);
    expect(run.status, run.stderr).toBe(0);
    /** 화면 모드마다 현재 탭의 계산된 글자색과 그 모드의 --on-warm */
    const tabColors = async (file: string) => {
      const window = new Window();
      try {
        const doc = window.document;
        doc.documentElement.innerHTML = readFileSync(join(dir, file), 'utf8');
        return ['light', 'dark'].map((theme) => {
          doc.documentElement.setAttribute('data-theme', theme);
          const onWarm = window.getComputedStyle(doc.documentElement).getPropertyValue('--on-warm').trim();
          const tab = doc.querySelector('.pages a.on');
          if (!tab) throw new Error(`${file}에 현재 탭이 없습니다.`);
          return { theme, color: window.getComputedStyle(tab).color, onWarm };
        });
      } finally {
        await window.happyDOM.close();
      }
    };
    for (const file of ['syntax.html', 'playground.html']) {
      const [light, dark] = await tabColors(file);
      // 값이 비어 저절로 같아지거나, 화면 모드가 바뀌지 않은 채로 비교하지 않게
      expect(light!.onWarm, file).not.toBe('');
      expect(dark!.onWarm, file).not.toBe(light!.onWarm);
      for (const { theme, color, onWarm } of [light!, dark!]) expect(color, `${file} ${theme}`).toBe(onWarm);
    }
  }, 60000);
});
