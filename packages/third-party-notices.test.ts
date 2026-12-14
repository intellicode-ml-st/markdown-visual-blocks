import { build } from 'esbuild';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appendNotice, bundledPackageDirs, noticeComment } from './third-party-notices.mjs';

const metafile = (...inputs: string[]) => ({ inputs: Object.fromEntries(inputs.map((i) => [i, {}])) });

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});
/** 가짜 node_modules 가 든 폴더. files 는 폴더 기준 경로와 내용 */
function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'mdv-notices-'));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
const pkg = (name: string, version: string, license: string) => JSON.stringify({ name, version, license });

describe('묶음에 든 외부 꾸러미 찾기', () => {
  it('node_modules 바로 아래 폴더를 꾸러미로 보고, 이름순으로 한 번씩 낸다', () => {
    const found = bundledPackageDirs(
      metafile(
        'packages/web/src/index.ts',
        'node_modules/markdown-it/lib/index.mjs',
        'node_modules/markdown-it/lib/renderer.mjs',
        'node_modules/entities/lib/esm/decode.js',
        'node_modules/@scope/pkg/dist/x.js',
        'node_modules/a/node_modules/b/index.js',
      ),
    );
    expect(found).toEqual([
      'node_modules/@scope/pkg',
      'node_modules/a/node_modules/b',
      'node_modules/entities',
      'node_modules/markdown-it',
    ]);
  });

  it('외부 꾸러미가 없으면 빈 목록', () => {
    expect(bundledPackageDirs(metafile('packages/engine/src/index.ts'))).toEqual([]);
  });
});

describe('고지 주석', () => {
  it('꾸러미마다 이름, 판, 라이선스 이름과 라이선스 파일 전문을 이름순으로 담는다', () => {
    const dir = fixture({
      'node_modules/zeta/package.json': pkg('zeta', '2.0.0', 'MIT'),
      'node_modules/zeta/LICENSE': 'Copyright (c) Zeta\n\nPermission is hereby granted',
      'node_modules/@s/alpha/package.json': pkg('@s/alpha', '1.2.3', 'BSD-2-Clause'),
      'node_modules/@s/alpha/LICENSE-MIT.txt': 'Copyright (c) Alpha',
    });
    const text = noticeComment(metafile('node_modules/zeta/i.js', 'node_modules/@s/alpha/i.js'), dir);
    expect(text.startsWith('/*!')).toBe(true);
    expect(text.endsWith('*/')).toBe(true);
    expect(text).toContain('@s/alpha 1.2.3 (BSD-2-Clause)');
    expect(text).toContain('zeta 2.0.0 (MIT)');
    expect(text).toContain('Copyright (c) Zeta\n\nPermission is hereby granted');
    expect(text.indexOf('@s/alpha')).toBeLessThan(text.indexOf('zeta 2.0.0'));
  });

  it('외부 꾸러미가 없으면 빈 문자열', () => {
    expect(noticeComment(metafile('packages/engine/src/index.ts'), '/')).toBe('');
  });

  it('라이선스 파일이 없는 꾸러미는 빌드를 멈춘다', () => {
    const dir = fixture({ 'node_modules/bare/package.json': pkg('bare', '1.0.0', 'MIT') });
    expect(() => noticeComment(metafile('node_modules/bare/i.js'), dir)).toThrow(/bare/);
  });

  it('주석을 닫는 글자(*/)가 든 라이선스는 빌드를 멈춘다', () => {
    const dir = fixture({
      'node_modules/odd/package.json': pkg('odd', '1.0.0', 'MIT'),
      'node_modules/odd/LICENSE': 'text */ more',
    });
    expect(() => noticeComment(metafile('node_modules/odd/i.js'), dir)).toThrow(/odd/);
  });
});

describe('결과물에 고지 붙이기', () => {
  const files = {
    'node_modules/m/package.json': pkg('m', '1.0.0', 'MIT'),
    'node_modules/m/LICENSE': 'Copyright (c) M',
  };

  it('파일 끝에 붙인다', () => {
    const dir = fixture({ ...files, 'out.js': 'console.log(1);\n' });
    appendNotice(join(dir, 'out.js'), metafile('node_modules/m/i.js'), dir);
    const out = readFileSync(join(dir, 'out.js'), 'utf8');
    expect(out.startsWith('console.log(1);\n')).toBe(true);
    expect(out.trimEnd().endsWith('*/')).toBe(true);
    expect(out).toContain('Copyright (c) M');
  });

  it('소스맵 줄이 있으면 그 앞에 넣어 소스맵 줄이 마지막에 남게 한다', () => {
    const dir = fixture({ ...files, 'out.js': 'console.log(1);\n//# sourceMappingURL=out.js.map\n' });
    appendNotice(join(dir, 'out.js'), metafile('node_modules/m/i.js'), dir);
    const out = readFileSync(join(dir, 'out.js'), 'utf8');
    expect(out.trimEnd().split('\n').at(-1)).toBe('//# sourceMappingURL=out.js.map');
    expect(out).toContain('Copyright (c) M');
  });

  it('외부 꾸러미가 없으면 파일을 바꾸지 않는다', () => {
    const dir = fixture({ 'out.js': 'console.log(1);\n' });
    appendNotice(join(dir, 'out.js'), metafile('packages/engine/src/index.ts'), dir);
    expect(readFileSync(join(dir, 'out.js'), 'utf8')).toBe('console.log(1);\n');
  });
});

describe('실제 결과물', () => {
  it('외부 코드를 묶는 빌드 스크립트는 모두 고지를 붙인다', () => {
    for (const script of [
      'packages/cli/esbuild.mjs',
      'packages/obsidian/esbuild.mjs',
      'packages/vscode/esbuild.mjs',
      'tools/guide/build.mjs',
    ]) {
      expect(readFileSync(script, 'utf8'), script).toMatch(/third-party-notices\.mts/);
    }
  });

  it('저장소에 든 플레이그라운드에는 지금 묶이는 외부 코드의 고지가 다 들어 있다', async () => {
    const result = await build({
      entryPoints: ['tools/guide/playground.ts'],
      bundle: true,
      platform: 'browser',
      format: 'iife',
      write: false,
      metafile: true,
      logLevel: 'silent',
    });
    const packages = bundledPackageDirs(result.metafile);
    expect(packages).toContain('node_modules/markdown-it');
    const html = readFileSync('docs/guide/playground.html', 'utf8');
    for (const dir of packages) {
      const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        name: string;
        version: string;
      };
      expect(html, `${name} 고지가 없음. npm run guide 로 다시 만든다`).toContain(`${name} ${version} (`);
    }
  }, 30000);
});
