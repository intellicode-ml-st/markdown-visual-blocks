import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { inlineScript } from './inline-script.mjs';

describe('script 요소 안에 넣을 글', () => {
  it.each(['</script>', '</SCRIPT>', '</Script >'])('%s 를 닫는 태그로 읽히지 않게 바꾼다', (tag) => {
    const out = inlineScript(`/*! Example: ${tag} inside a license. */`);
    expect(out).not.toMatch(/<\/script/i);
    expect(out).toBe(`/*! Example: <\\/${tag.slice(2)} inside a license. */`);
  });

  it('바꾼 글도 JavaScript 로서 뜻이 같다', () => {
    const source = 'var s = "</SCRIPT>"; var r = /<\\/script>/i;';
    // 바꾼 글이 같은 값을 내는지 직접 돌려 본다
    const run = (code: string) => new Function(`${code} return [s, r.test("</script>")];`)() as unknown;
    expect(run(inlineScript(source))).toEqual(run(source));
  });

  it('닫는 태그가 없으면 그대로 둔다', () => {
    expect(inlineScript('console.log("<scripts>");')).toBe('console.log("<scripts>");');
  });

  it('가이드 빌드는 스크립트를 이 함수로 넣는다', () => {
    const source = readFileSync(fileURLToPath(new URL('./build.mjs', import.meta.url)), 'utf8');
    expect(source).toMatch(/from '\.\/inline-script\.mts'/);
    expect(source).not.toMatch(/replace\(\/<\\\/script\//);
  });
});
