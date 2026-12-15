import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REPO_URL, licenseComment, sourceBanner } from './own-notice.mjs';

describe('우리 코드의 고지', () => {
  it('머리 주석은 한 줄이고 이름, 판, 라이선스, 그 판의 소스 주소를 담는다', () => {
    expect(REPO_URL).toBe('https://github.com/intellicode-ml-st/markdown-visual-blocks');
    expect(sourceBanner('0.1.0-rc.1')).toBe(
      '/*! MD Visual Block 0.1.0-rc.1 | GPL-3.0-only | 소스: https://github.com/intellicode-ml-st/markdown-visual-blocks/tree/0.1.0-rc.1 */',
    );
  });

  it('GPL 주석은 LICENSE 전문을 그대로 담는다', () => {
    const comment = licenseComment();
    expect(comment.startsWith('/*!\n')).toBe(true);
    expect(comment.endsWith('\n*/')).toBe(true);
    expect(comment).toContain(readFileSync('LICENSE', 'utf8').trimEnd());
  });

  it('Obsidian 과 명령줄 빌드 스크립트는 머리 주석을 쓰고, Obsidian 은 GPL 전문도 쓴다', () => {
    const obsidian = readFileSync('packages/obsidian/esbuild.mjs', 'utf8');
    const cli = readFileSync('packages/cli/esbuild.mjs', 'utf8');
    expect(obsidian).toMatch(/own-notice\.mts/);
    expect(obsidian).toMatch(/sourceBanner\(/);
    expect(obsidian).toMatch(/licenseComment\(\)/);
    expect(cli).toMatch(/own-notice\.mts/);
    expect(cli).toMatch(/sourceBanner\(/);
    expect(cli).not.toMatch(/licenseComment\(\)/);
  });
});
