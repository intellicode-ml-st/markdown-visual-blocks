/**
 * 편집기의 오류 표시. 전용 블록의 경고를 편집기의 물결 밑줄과 "문제" 창에 보인다.
 * 미리보기를 열지 않아도 보인다. 진단을 만드는 일은 문서 공통부가 하고, 여기서는 편집기에 싣기만 한다.
 */
import * as vscode from 'vscode';
import { diagnose } from '@mdv/markdown';

const DELAY_MS = 300;
const ours = (document: vscode.TextDocument): boolean =>
  document.languageId === 'markdown' || document.languageId === 'mdv';

export function startDiagnostics(context: vscode.ExtensionContext): void {
  const collection = vscode.languages.createDiagnosticCollection('mdv');
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const refresh = (document: vscode.TextDocument): void => {
    // 닫힌 문서의 표시는 다시 만들지 않는다
    if (!ours(document) || document.isClosed) return;
    try {
      const found = diagnose(document.getText(), document.languageId === 'mdv');
      collection.set(
        document.uri,
        found.map((d) => {
          const line = Math.min(d.line - 1, document.lineCount - 1);
          const diagnostic = new vscode.Diagnostic(
            document.lineAt(line).range,
            d.message,
            d.fatal ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
          );
          diagnostic.source = 'mdv';
          diagnostic.code = d.ref;
          return diagnostic;
        }),
      );
    } catch {
      // 진단을 만들지 못해도 편집을 막지 않는다. 지난 표시는 지운다
      collection.delete(document.uri);
    }
  };
  const later = (document: vscode.TextDocument): void => {
    const key = document.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        refresh(document);
      }, DELAY_MS),
    );
  };

  context.subscriptions.push(
    collection,
    vscode.workspace.onDidOpenTextDocument(refresh),
    vscode.workspace.onDidChangeTextDocument((event) => later(event.document)),
    vscode.workspace.onDidCloseTextDocument((document) => {
      const key = document.uri.toString();
      clearTimeout(timers.get(key));
      timers.delete(key);
      collection.delete(document.uri);
    }),
  );
  vscode.workspace.textDocuments.forEach(refresh);
}
