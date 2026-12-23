import { describe, expect, it } from 'vitest';
import { renderGuide } from './render.js';

describe('가이드의 목차 제목', () => {
  it('제목의 글자만 적고 Markdown 기호는 남기지 않는다', () => {
    const { headings } = renderGuide('## 내용에 맞추는 `@auto`\n\n### **굵은** [링크](a.md) 제목\n');
    expect(headings.map((h) => h.text)).toEqual(['내용에 맞추는 @auto', '굵은 링크 제목']);
  });
});
