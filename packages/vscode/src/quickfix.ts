/** 옛 표기의 빠른 수정. 무엇을 고칠지는 문서 공통부가 정하고, 여기서는 편집기의 고침으로 바꾸기만 한다. */
import * as vscode from 'vscode';
import { editsWith, fixText, type TextEdit } from '@mdv/markdown';

export function registerQuickFixes(): vscode.Disposable {
  return vscode.languages.registerCodeActionsProvider(
    ['markdown', 'mdv'],
    {
      provideCodeActions(document, range, context) {
        // 커서가 움직일 때마다 불린다. 우리 밑줄이 없는 줄에서는 문서를 읽지 않는다
        const ours = context.diagnostics.filter((d) => d.source === 'mdv');
        if (ours.length === 0) return [];
        // 밑줄은 조금 늦게 갱신되고, 여러 줄 값의 본문에도 생긴다. 지금 글로 고칠 줄을 다시 고른다
        const { edits } = fixText(document.getText(), document.languageId === 'mdv');
        const here = edits.filter((e) => e.line - 1 >= range.start.line && e.line - 1 <= range.end.line);
        if (here.length === 0) return [];

        const action = (title: string, list: TextEdit[]): vscode.CodeAction => {
          const made = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
          made.edit = new vscode.WorkspaceEdit();
          for (const { line, column, from, to } of list) {
            const span = new vscode.Range(line - 1, column, line - 1, column + from.length);
            made.edit.replace(document.uri, span, to);
          }
          return made;
        };
        const actions = here.map((edit) => {
          const list = editsWith(edits, edit);
          const also = list.length > 1 ? ` (같은 이름의 아래 ${list.length - 1}줄도 함께)` : '';
          const made = action(`${edit.to} 로 고치기${also}`, list);
          made.diagnostics = ours.filter((d) => d.range.start.line === edit.line - 1 && d.code === edit.ref);
          made.isPreferred = true;
          return made;
        });
        if (edits.length > 1)
          actions.push(action(`이 문서의 옛 표기 모두 고치기 (${edits.length}줄)`, edits));
        return actions;
      },
    },
    { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
  );
}
