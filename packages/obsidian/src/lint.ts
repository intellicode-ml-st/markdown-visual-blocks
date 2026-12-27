/**
 * 편집 중 진단 표시와 옛 표기 고치기. 무엇이 틀렸고 어떻게 고칠지는 문서 공통부가 정하고,
 * 여기서는 Obsidian 이 제공하는 편집기 진단 기능(@codemirror/lint)에 싣기만 한다.
 */
import { linter, type Action, type Diagnostic } from '@codemirror/lint';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { diagnose, editsWith, fixText, LANGUAGE, type Diagnosis, type TextEdit } from '@mdv/markdown';

/** 입력을 멈추고 진단하기까지. VS Code 와 같다 */
const DELAY_MS = 300;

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
  if (!text.includes(LANGUAGE)) return [];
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

export const mdvLint = (): Extension => [linter(lint, { delay: DELAY_MS }), theme];
