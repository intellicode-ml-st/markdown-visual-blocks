/**
 * 편집 중 진단 표시와 옛 표기 고치기. 무엇이 틀렸고 어떻게 고칠지는 문서 공통부가 정하고,
 * 여기서는 Obsidian 이 제공하는 편집기 진단 기능(@codemirror/lint)에 싣기만 한다.
 */
import { linter, type Action, type Diagnostic } from '@codemirror/lint';
import { Compartment, type Extension, type Text } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import {
  diagnose,
  editsWith,
  findBlocks,
  fixText,
  LANGUAGE,
  type Diagnosis,
  type TextEdit,
} from '@mdv/markdown';

/** 전용 블록을 여는 것처럼 보이는 줄. 입력할 때마다 보므로 이것이 있을 때만 블록을 찾는다 */
const OPENING = new RegExp(`(?:\`{3,}|~{3,})[ \\t]*${LANGUAGE}(?![^\\s\`])`);
/** 다른 코드 블록 안에 예시로 적은 것은 블록이 아니다 */
const hasBlock = (doc: Text): boolean => {
  const text = doc.toString();
  return OPENING.test(text) && findBlocks(text).length > 0;
};

/** 한 번의 편집으로 넣는다. 이름을 붙이지 않으면 바로 앞의 입력과 합쳐져 함께 되돌려진다 */
function apply(view: EditorView, edits: TextEdit[]): void {
  const changes = edits.map(({ line, column, from, to }) => {
    const start = view.state.doc.line(line).from + column;
    return { from: start, to: start + from.length, insert: to };
  });
  if (changes.length > 0) view.dispatch({ changes, userEvent: 'mdv.fix' });
}

/** 단추를 누를 때까지 글이 바뀌었을 수 있다. 진단할 때의 고침을 쓰지 않고 지금 글로 다시 고른다 */
const editsNow = (view: EditorView): TextEdit[] => fixText(view.state.doc.toString()).edits;

function actionsFor(found: Diagnosis, edits: TextEdit[]): Action[] {
  const edit = edits.find((e) => e.line === found.line && e.ref === found.ref);
  if (!edit) return [];
  const below = editsWith(edits, edit).length - 1;
  const actions: Action[] = [
    {
      name: below > 0 ? `이 줄 고치기 (같은 이름의 아래 ${below}줄도 함께)` : '이 줄 고치기',
      apply: (view, from) => {
        const now = editsNow(view);
        const line = view.state.doc.lineAt(from).number;
        const target = now.find((e) => e.line === line);
        if (target) apply(view, editsWith(now, target));
      },
    },
  ];
  if (edits.length > 1)
    actions.push({
      name: `이 문서의 옛 표기 모두 고치기 (${edits.length}줄)`,
      apply: (view) => apply(view, editsNow(view)),
    });
  return actions;
}

function lint(view: EditorView): Diagnostic[] {
  const { doc } = view.state;
  const text = doc.toString();
  if (!OPENING.test(text)) return [];
  try {
    const found = diagnose(text);
    const edits = found.some((d) => d.fix) ? fixText(text).edits : [];
    return found.map((d) => {
      const line = doc.line(Math.min(d.line, doc.lines));
      // 들여쓰기와 인용 표시에는 긋지 않는다
      const lead = /^[\s>]*/.exec(line.text)![0].length;
      const from = line.from + lead;
      return {
        from,
        to: Math.max(from, line.from + line.text.trimEnd().length),
        severity: d.fatal ? 'error' : 'warning',
        source: d.ref,
        message: d.message,
        renderMessage: () => {
          const message = view.dom.ownerDocument.createElement('span');
          message.className = 'mdv-lint';
          message.textContent = d.message;
          return message;
        },
        actions: actionsFor(d, edits),
      };
    });
  } catch (error) {
    // 진단을 만들지 못해도 편집을 막지 않는다. 지난 표시는 지운다
    console.warn('[mdv] 진단하지 못했다', error);
    return [];
  }
}

/** 편집기의 기본 색은 어두운 테마에서 흰 바탕에 옅은 글씨가 된다. 우리 진단이 든 설명 창만 테마에 맞춘다 */
const theme = EditorView.theme({
  '.cm-tooltip:has(.mdv-lint)': {
    maxWidth: 'min(480px, 90vw)',
    border: '1px solid var(--background-modifier-border)',
    borderRadius: 'var(--radius-s)',
    backgroundColor: 'var(--background-primary)',
    boxShadow: 'var(--shadow-s)',
    color: 'var(--text-normal)',
    fontFamily: 'var(--font-interface)',
    fontSize: 'var(--font-ui-small)',
  },
  '.cm-tooltip:has(.mdv-lint) .cm-diagnosticAction': {
    height: 'auto',
    margin: '4px 6px 2px 0',
    padding: '4px 8px',
    whiteSpace: 'normal',
    color: 'var(--text-normal)',
    backgroundColor: 'var(--interactive-normal)',
  },
  '.cm-tooltip:has(.mdv-lint) .mdv-lint': { display: 'block' },
});

/**
 * 설정은 넘기지 않는다. 진단 모듈은 모든 플러그인의 설정을 하나로 합치는데, Obsidian 1.12.7 까지의 모듈은
 * 기다리는 시간(delay)이 서로 다르면 예외를 던져 노트가 열리지 않는다.
 */
const on: Extension = linter(lint);
const off: Extension = [];

/**
 * 진단기는 돌 때마다 편집기의 진단 목록을 통째로 바꿔, 다른 플러그인이 직접 넣은 표시를 지운다.
 * 그래서 전용 블록이 있는 노트에서만 켠다. 한 번 켜면 블록이 없어져도 두어 남은 밑줄을 지우게 한다.
 */
const slot = new Compartment();
const starter = ViewPlugin.fromClass(
  class {
    private closed = false;
    constructor(private readonly view: EditorView) {
      this.check();
    }
    update(update: ViewUpdate): void {
      if (update.docChanged) this.check();
    }
    destroy(): void {
      this.closed = true;
    }
    private check(): void {
      if (this.isOff() && hasBlock(this.view.state.doc)) queueMicrotask(() => this.start());
    }
    /** 편집기는 갱신하는 도중에 다시 바꿀 수 없어 갱신이 끝난 바로 뒤에 켠다 */
    private start(): void {
      if (!this.closed && this.isOff()) this.view.dispatch({ effects: slot.reconfigure(on) });
    }
    private isOff(): boolean {
      return slot.get(this.view.state) === off;
    }
  },
);

export const mdvLint = (): Extension => [slot.of(off), starter, theme];
