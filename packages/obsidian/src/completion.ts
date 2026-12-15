import { EditorSuggest, type Editor, type EditorPosition, type EditorSuggestTriggerInfo } from 'obsidian';
import type { SyntaxItem } from '@mdv/engine';
import { completeAt } from '@mdv/markdown';

export class MdvSuggest extends EditorSuggest<SyntaxItem> {
  private items: SyntaxItem[] = [];

  override onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
    // 일반 문장을 쓰는 동안에는 문서 전체를 읽지 않는다.
    const before = editor.getLine(cursor.line).slice(0, cursor.ch);
    if (!/(?:^\s*(?:>\s*)*|[{:,]\s*)\/?[a-z-]+$|[{:,/]$|\s@[a-z]*$/i.test(before)) return null;
    const text = editor.getValue();
    if (!text.includes('mdv')) return null;
    const result = completeAt(text, cursor.line, cursor.ch);
    if (!result || (result.items.length === 1 && result.items[0]!.insert === result.query)) return null;
    this.items = result.items;
    return {
      start: { line: cursor.line, ch: result.start },
      end: { line: cursor.line, ch: result.end },
      query: result.query,
    };
  }

  override getSuggestions(): SyntaxItem[] {
    return this.items;
  }

  override renderSuggestion(item: SyntaxItem, el: HTMLElement): void {
    el.createDiv({ cls: 'suggestion-title', text: item.label });
    el.createDiv({ cls: 'suggestion-note', text: item.example });
  }

  override selectSuggestion(item: SyntaxItem): void {
    if (!this.context) return;
    const { editor, start, end } = this.context;
    editor.replaceRange(item.insert, start, end);
    editor.setCursor({ line: start.line, ch: start.ch + item.insert.length });
  }
}
