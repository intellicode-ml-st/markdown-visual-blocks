import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { type DefaultTreeAdapterMap, parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { inlineScript } from './inline-script.mjs';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

/**
 * 브라우저와 같은 규칙으로 HTML 을 읽어 요소를 차례로 낸다. script 안의 "double escaped" 상태까지 따르는
 * parse5 를 쓴다 (happy-dom 은 이 상태를 따르지 않아 깨진 쪽도 멀쩡하게 읽는다)
 */
function elementsOf(html: string): Element[] {
  const found: Element[] = [];
  const walk = (node: Node): void => {
    if ('tagName' in node) found.push(node);
    if ('childNodes' in node) node.childNodes.forEach(walk);
  };
  walk(parse(html));
  return found;
}
const textOf = (element: Element): string =>
  element.childNodes.map((child) => ('value' in child ? child.value : '')).join('');
const attr = (element: Element, name: string): string | undefined =>
  element.attrs.find((a) => a.name === name)?.value;

/** 글을 script 에 넣고 뒤에 p 를 둔 쪽. 스크립트가 제자리에서 닫히면 script 글이 그대로이고 p 가 남는다 */
function embed(script: string): { scripts: string[]; after: boolean } {
  const elements = elementsOf(`<!DOCTYPE html><body><script>${script}</script><p id="after"></p></body>`);
  return {
    scripts: elements.filter((e) => e.tagName === 'script').map(textOf),
    after: elements.some((e) => e.tagName === 'p' && attr(e, 'id') === 'after'),
  };
}

describe('script 요소 안에 넣을 글', () => {
  it.each([
    '</script>',
    '</SCRIPT>',
    '</Script >',
    '<!-- <script>',
    '<!-- <SCRIPT </script>',
    'Example: <!-- and <script> in a license.',
  ])('%s 가 든 글도 스크립트가 제자리에서 닫힌다', (tag) => {
    const text = `/*! ${tag} */ var a = 1;`;
    expect(embed(inlineScript(text))).toEqual({ scripts: [inlineScript(text)], after: true });
  });

  it('바꾸지 않으면 실제로 깨진다 (시험에 쓰는 해석기가 이 상태를 따르는지 확인)', () => {
    expect(embed('/*! <!-- <script> */ var a = 1;').after).toBe(false);
    expect(embed('/*! </SCRIPT> */ var a = 1;').scripts).toEqual(['/*! ']);
  });

  it('바꾼 글도 JavaScript 로서 뜻이 같다 (문자열, 템플릿, 정규식)', () => {
    const source = [
      'var s = "</SCRIPT> <!-- <script>";',
      'var t = `<!--${1}<script></script>`;',
      'var r = /^<!--|<script|<\\/script>/iu;',
      'var q = new RegExp(`^(?:<!---?>|<!--(?:[^-]|-[^-]))`);',
      'return [s, t, r.test("<!--"), r.test("<SCRIPT"), r.test("</script>"), q.test("<!-- x"), q.test("<!--->")];',
    ].join('\n');
    const changed = inlineScript(source);
    expect(changed).toContain('\\x3C');
    // 바꾼 글이 같은 값을 내는지 직접 돌려 본다
    const run = (code: string) => new Function(code)() as unknown;
    expect(run(changed)).toEqual(run(source));
  });

  it('바꿀 꼴이 없으면 그대로 둔다. 압축된 비교식의 <script 는 코드라서 건드리지 않는다', () => {
    const text =
      'console.log("<p>", "<!-", "</scrip", "<\\/script>", "<script>", a<b, 1<scriptLimit, i<scripts.length);';
    expect(inlineScript(text)).toBe(text);
  });

  it('esbuild 가 압축한 코드에 써도 닫는 꼴이 남지 않고, 문법과 값이 그대로다', async () => {
    const source =
      'globalThis.r = [1 < scriptLimit, i < scripts.length, a < !--b, 1 < /script/.test(y), "</script>", `</SCRIPT>`, "<!--", "<script>"];';
    const { outputFiles } = await build({
      stdin: { contents: source },
      bundle: true,
      format: 'iife',
      minify: true,
      write: false,
      logLevel: 'silent',
    });
    const minified = outputFiles[0]!.text;
    const changed = inlineScript(minified);
    expect(changed).not.toMatch(/<!--|<\/script/i);
    const run = (code: string) => {
      const context: Record<string, unknown> = {
        scriptLimit: 5,
        scripts: [1, 2],
        i: 1,
        a: 1,
        b: 3,
        y: 'script',
      };
      context.globalThis = context;
      vm.runInNewContext(code, context);
      return context.r;
    };
    expect(run(changed)).toEqual(run(minified));
  });

  it('가이드 빌드는 스크립트를 이 함수로 넣고, JSON 에는 쓰지 않는다', () => {
    const source = readFileSync(fileURLToPath(new URL('./build.mjs', import.meta.url)), 'utf8');
    expect(source).toMatch(/from '\.\/inline-script\.mts'/);
    expect(source).not.toMatch(/replace\(\/<\\\/script\//);
    expect(source).not.toMatch(/inlineScript\(JSON/);
  });
});

describe('저장소에 든 가이드 쪽', () => {
  it.each(['syntax', 'usage', 'playground'])(
    '%s.html 의 스크립트는 모두 제자리에서 닫히고 문법 오류 없이 읽힌다',
    (page) => {
      const html = readFileSync(
        fileURLToPath(new URL(`../../docs/guide/${page}.html`, import.meta.url)),
        'utf8',
      );
      const scripts = elementsOf(html).filter((e) => e.tagName === 'script');
      // 스크립트 안에서 삼켜진 여는 태그가 없다면, 글에 나오는 여는 태그 수와 해석한 스크립트 수가 같다
      expect(scripts).toHaveLength(html.match(/<script[\s>]/gi)?.length ?? 0);
      for (const script of scripts) {
        const text = textOf(script);
        if (attr(script, 'type') === 'application/json') expect(() => JSON.parse(text)).not.toThrow();
        else expect(() => new vm.Script(text)).not.toThrow();
      }
    },
  );
});
