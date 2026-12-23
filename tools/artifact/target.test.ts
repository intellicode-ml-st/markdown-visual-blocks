/** artifact 의 주소는 target.json 과 README 두 곳에 있다(docs/workflow.md 2절). 한쪽만 바꾸면 링크가 끊긴다 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('artifact 의 주소', () => {
  it('README 의 artifact 링크는 모두 target.json 의 주소다', () => {
    const { url } = JSON.parse(read('./target.json')) as { url: string };
    const links = read('../../README.md').match(/https:\/\/claude\.ai\/[^\s)]*/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    expect(new Set(links)).toEqual(new Set([url]));
  });
});
