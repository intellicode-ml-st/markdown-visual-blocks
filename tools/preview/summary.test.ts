// @vitest-environment happy-dom
import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';
import { extendMarkdownIt } from '../../packages/markdown/src/index';
import { mountAll } from '../../packages/web/src/index';
import { publish, RESULT_ID, summarize } from './summary';

const md = extendMarkdownIt(new MarkdownIt({ html: false }));
function show(text: string): void {
  document.body.innerHTML = `<main>${md.render(text)}</main><script type="application/json" id="${RESULT_ID}"></script>`;
  mountAll(document);
}

describe('그린 결과의 요약 (R018)', () => {
  it('블록 수와 그림 수를 센다. 설정 블록은 그림이 아니다', () => {
    show('# 제목\n\n```mdv\nconfig\nfill: lightyellow\n```\n\n```mdv\nbox 가\n```\n\n```mdv\nbox 나\n```\n');
    expect(summarize(document, [], true)).toMatchObject({ done: true, blocks: 3, figures: 2, warnings: [], errors: [] });
  });
  it('경고를 문서 기준 줄 번호와 진단 번호로 싣는다', () => {
    show('글\n\n```mdv\nbox 가\n없는종류 나\n```\n');
    const result = summarize(document, [], true);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toMatchObject({ line: 5 });
    expect(result.warnings[0]!.ref).toMatch(/^MDV\d{4}$/);
  });
  it('전용 블록이 없는 문서는 0으로 드러난다', () => {
    show('# 글만 있는 문서\n\n```js\nlet a = 1;\n```\n');
    expect(summarize(document, [], true)).toMatchObject({ blocks: 0, figures: 0 });
  });
  it('화면에서 난 예외와 끝났는지를 그대로 싣고, 화면에 남긴다', () => {
    show('```mdv\nbox 가\n```\n');
    const result = summarize(document, ['TypeError: x'], false);
    expect(result).toMatchObject({ done: false, errors: ['TypeError: x'] });
    publish(document, result);
    expect(JSON.parse(document.getElementById(RESULT_ID)!.textContent!)).toEqual(result);
  });
});
