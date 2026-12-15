import { build } from 'esbuild';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { attachNotice, bundledPackageDirs, noticeComment, writeOutputs } from './third-party-notices.mjs';

/** 출력 하나에 입력들이 들어간 metafile. 입력마다 출력에 들어간 바이트 수를 줄 수 있다(기본 1) */
const metafile = (...inputs: (string | [string, number])[]) => ({
  outputs: {
    'out.js': {
      inputs: Object.fromEntries(
        inputs.map((i) =>
          typeof i === 'string' ? [i, { bytesInOutput: 1 }] : [i[0], { bytesInOutput: i[1] }],
        ),
      ),
    },
  },
});

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});
/** 가짜 꾸러미가 든 임시 폴더. files 는 폴더 기준 경로와 내용 */
function fixture(files: Record<string, string>): string {
  // macOS 의 임시 폴더는 링크 너머에 있다. esbuild 가 링크를 따라간 경로와 맞추려고 실제 경로를 쓴다
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-notices-')));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
const pkg = (name: string, version: string, license: string) => JSON.stringify({ name, version, license });
/** at 폴더 아래 라이선스 파일을 갖춘 꾸러미 하나 */
const licensed = (at: string, name: string, code: string, extra: object = {}) => ({
  [`${at}/package.json`]: JSON.stringify({ name, version: '1.0.0', license: 'MIT', ...extra }),
  [`${at}/LICENSE`]: `Copyright (c) ${name}`,
  [`${at}/index.js`]: code,
});

describe('결과물에 든 외부 꾸러미 찾기', () => {
  it('node_modules 바로 아래 폴더를 꾸러미로 보고, 이름순으로 한 번씩 낸다', () => {
    const found = bundledPackageDirs(
      metafile(
        'packages/web/src/index.ts',
        'node_modules/markdown-it/lib/index.mjs',
        'node_modules/markdown-it/lib/renderer.mjs',
        'node_modules/entities/lib/esm/decode.js',
        'node_modules/@scope/pkg/dist/x.js',
        'node_modules/a/node_modules/b/index.js',
        // 검증용 작업 폴더처럼 node_modules 가 다른 저장소로 링크되어 있을 때
        '../main/node_modules/linked/index.js',
      ),
    );
    expect(found).toEqual([
      'node_modules/@scope/pkg',
      'node_modules/a/node_modules/b',
      'node_modules/entities',
      '../main/node_modules/linked',
      'node_modules/markdown-it',
    ]);
  });

  it('외부 꾸러미가 없으면 빈 목록', () => {
    expect(bundledPackageDirs(metafile('packages/engine/src/index.ts'))).toEqual([]);
  });

  it('출력에 들어가지 않은 입력과 빌드가 뺀 파일((disabled):)은 세지 않는다', () => {
    const found = bundledPackageDirs(
      metafile(['node_modules/shaken/index.js', 0], '(disabled):node_modules/dis/node.js'),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['저장소 밖', '../outside-foo/index.js'],
    ['저장소 안이지만 packages/, tools/ 밖', 'vendor/foo/index.js'],
  ])('%s이면서 node_modules 안도 아닌 코드가 들어 있으면 빌드를 멈춘다', (_, input) => {
    expect(() => bundledPackageDirs(metafile(input))).toThrow(input);
  });
});

describe('실제 esbuild 결과에서 외부 꾸러미 찾기', () => {
  /**
   * proj 가 빌드할 작업 폴더이고, 우리 코드는 proj/src 에만 있다.
   * links 는 proj/node_modules 안의 링크 이름과 가리킬 곳이다
   */
  async function bundle(entry: string, files: Record<string, string>, links: Record<string, string>) {
    const dir = fixture({ 'proj/src/entry.js': entry, 'proj/node_modules/.keep': '', ...files });
    for (const [name, target] of Object.entries(links)) {
      symlinkSync(target, join(dir, 'proj/node_modules', name));
    }
    const proj = join(dir, 'proj');
    const result = await build({
      entryPoints: ['src/entry.js'],
      absWorkingDir: proj,
      bundle: true,
      platform: 'browser',
      format: 'iife',
      write: false,
      metafile: true,
      logLevel: 'silent',
    });
    return { metafile: result.metafile, where: { cwd: proj, own: [join(proj, 'src')] } };
  }

  it('트리 셰이킹으로 빠진 꾸러미와 빌드가 뺀 파일은 빼고, 링크된 node_modules 의 꾸러미는 센다', async () => {
    const { metafile, where } = await bundle(
      [
        'import { k } from "kept";',
        'import { s } from "shaken";',
        'import { v } from "viaother";',
        'const d = require("dis");',
        'console.log(k, v, d);',
      ].join('\n'),
      {
        ...licensed('proj/node_modules/kept', 'kept', 'export const k = "kept";'),
        // 라이선스 파일이 없다. 셌다면 고지를 만들다 멈춘다
        'proj/node_modules/shaken/package.json': JSON.stringify({
          name: 'shaken',
          version: '1.0.0',
          sideEffects: false,
        }),
        'proj/node_modules/shaken/index.js': 'export const s = "shaken";',
        // 브라우저 빌드에서는 node.js 를 빼라고 적은 꾸러미
        ...licensed('proj/node_modules/dis', 'dis', 'require("./node.js"); exports.d = "dis";', {
          browser: { './node.js': false },
        }),
        'proj/node_modules/dis/node.js': 'module.exports = "node only";',
        ...licensed('other/node_modules/viaother', 'viaother', 'export const v = "via";'),
      },
      { viaother: '../../other/node_modules/viaother' },
    );
    expect(Object.keys(metafile.inputs)).toContain('node_modules/shaken/index.js');
    expect(Object.keys(metafile.inputs)).toContain('(disabled):node_modules/dis/node.js');
    expect(bundledPackageDirs(metafile, where)).toEqual([
      'node_modules/dis',
      'node_modules/kept',
      '../other/node_modules/viaother',
    ]);
    const text = noticeComment(metafile, where);
    expect(text).toContain('Copyright (c) viaother');
    expect(text).not.toContain('shaken');
  });

  it.each([
    ['저장소 밖', 'outside-foo', '../../outside-foo', '../outside-foo/index.js'],
    ['저장소 안', 'proj/vendor/foo', '../vendor/foo', 'vendor/foo/index.js'],
  ])(
    'file: 처럼 node_modules 밖(%s)을 가리키는 링크로 들인 꾸러미가 있으면 빌드를 멈춘다',
    async (_, at, link, input) => {
      const { metafile, where } = await bundle(
        'import { f } from "foo"; console.log(f);',
        licensed(at, 'foo', 'export const f = "foo";'),
        { foo: link },
      );
      expect(Object.keys(metafile.inputs)).toContain(input);
      expect(() => bundledPackageDirs(metafile, where)).toThrow(input);
    },
  );
});

describe('고지 주석', () => {
  it('꾸러미마다 이름, 판, 라이선스 이름과 라이선스 파일 전문을 이름순으로 담는다', () => {
    const dir = fixture({
      'node_modules/zeta/package.json': pkg('zeta', '2.0.0', 'MIT'),
      'node_modules/zeta/LICENSE': 'Copyright (c) Zeta\n\nPermission is hereby granted',
      'node_modules/@s/alpha/package.json': pkg('@s/alpha', '1.2.3', 'BSD-2-Clause'),
      'node_modules/@s/alpha/LICENSE-MIT.txt': 'Copyright (c) Alpha',
    });
    const text = noticeComment(metafile('node_modules/zeta/i.js', 'node_modules/@s/alpha/i.js'), {
      cwd: dir,
    });
    expect(text.startsWith('/*!')).toBe(true);
    expect(text.endsWith('*/')).toBe(true);
    expect(text).toContain('@s/alpha 1.2.3 (BSD-2-Clause)');
    expect(text).toContain('zeta 2.0.0 (MIT)');
    expect(text).toContain('Copyright (c) Zeta\n\nPermission is hereby granted');
    expect(text.indexOf('@s/alpha')).toBeLessThan(text.indexOf('zeta 2.0.0'));
  });

  it('외부 꾸러미가 없으면 빈 문자열', () => {
    expect(noticeComment(metafile('packages/engine/src/index.ts'))).toBe('');
  });

  it('라이선스 파일이 없는 꾸러미는 빌드를 멈춘다', () => {
    const dir = fixture({ 'node_modules/bare/package.json': pkg('bare', '1.0.0', 'MIT') });
    expect(() => noticeComment(metafile('node_modules/bare/i.js'), { cwd: dir })).toThrow(/bare/);
  });

  it('주석을 닫는 글자(*/)가 든 라이선스는 빌드를 멈춘다', () => {
    const dir = fixture({
      'node_modules/odd/package.json': pkg('odd', '1.0.0', 'MIT'),
      'node_modules/odd/LICENSE': 'text */ more',
    });
    expect(() => noticeComment(metafile('node_modules/odd/i.js'), { cwd: dir })).toThrow(/odd/);
  });
});

describe('스크립트에 고지 붙이기', () => {
  it('끝에 붙인다', () => {
    expect(attachNotice('console.log(1);\n', '/*! N */')).toBe('console.log(1);\n/*! N */\n');
  });

  it('소스맵 줄이 있으면 그 앞에 넣어 소스맵 줄이 마지막에 남게 한다', () => {
    expect(attachNotice('console.log(1);\n//# sourceMappingURL=out.js.map\n', '/*! N */')).toBe(
      'console.log(1);\n/*! N */\n//# sourceMappingURL=out.js.map\n',
    );
  });

  it('고지가 없으면 그대로 둔다', () => {
    expect(attachNotice('console.log(1);\n', '')).toBe('console.log(1);\n');
  });
});

describe('결과물 쓰기', () => {
  const m = {
    'node_modules/m/package.json': pkg('m', '1.0.0', 'MIT'),
    'node_modules/m/LICENSE': 'Copyright (c) M',
  };

  it('스크립트에는 고지를 붙여 쓰고, 소스맵 파일은 그대로 쓴다. 폴더가 없으면 만든다', () => {
    const dir = fixture(m);
    writeOutputs(
      [
        {
          metafile: metafile('node_modules/m/i.js'),
          outputFiles: [
            { path: join(dir, 'dist/out.js'), text: 'console.log(1);\n//# sourceMappingURL=out.js.map\n' },
            { path: join(dir, 'dist/out.js.map'), text: '{"version":3}' },
          ],
        },
      ],
      { cwd: dir },
    );
    const out = readFileSync(join(dir, 'dist/out.js'), 'utf8');
    expect(out).toContain('Copyright (c) M');
    expect(out.trimEnd().split('\n').at(-1)).toBe('//# sourceMappingURL=out.js.map');
    expect(readFileSync(join(dir, 'dist/out.js.map'), 'utf8')).toBe('{"version":3}');
  });

  it('고지를 하나라도 만들지 못하면 아무 파일도 쓰지 않아 예전 결과물이 남는다', () => {
    const dir = fixture({
      ...m,
      'node_modules/bare/package.json': pkg('bare', '1.0.0', 'MIT'),
      'dist/a.js': 'old a',
      'dist/b.js': 'old b',
    });
    const output = (input: string, file: string, text: string) => ({
      metafile: metafile(input),
      outputFiles: [{ path: join(dir, file), text }],
    });
    expect(() =>
      writeOutputs(
        [
          output('node_modules/m/i.js', 'dist/a.js', 'new a'),
          output('node_modules/bare/i.js', 'dist/b.js', 'new b'),
        ],
        { cwd: dir },
      ),
    ).toThrow(/bare/);
    expect(readFileSync(join(dir, 'dist/a.js'), 'utf8')).toBe('old a');
    expect(readFileSync(join(dir, 'dist/b.js'), 'utf8')).toBe('old b');
  });

  it('write: false 로 빌드하지 않은 결과는 받지 않는다', () => {
    expect(() => writeOutputs([{ metafile: metafile() }])).toThrow(/write: false/);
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
    // node_modules 가 다른 저장소로 링크된 작업 폴더에서는 앞쪽 경로가 달라지므로 이름으로 본다
    expect(packages.some((dir) => dir.endsWith('node_modules/markdown-it'))).toBe(true);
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
