/** VS Code 어댑터의 시작점. 호스트의 기능을 부르는 코드는 이 패키지에만 있다 (의존 규칙 6). */
import * as vscode from 'vscode';
import {
  buildFile,
  convertDocument,
  convertDocumentToMarkdown,
  reconvertOnSave,
  saveBlockImage,
} from './commands';
import { extendMarkdownIt, type MarkdownItLike } from '@mdv/markdown';
import { registerCompletions } from './completion';
import { startDiagnostics } from './diagnostics';
import { cleanFragment, createFragmentEnv } from './fragment';
import { registerQuickFixes } from './quickfix';

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    registerCompletions(),
    registerQuickFixes(),
    vscode.commands.registerCommand('mdv.buildFile', () => buildFile(context)),
    vscode.commands.registerCommand('mdv.saveBlockImage', () => saveBlockImage(context)),
    vscode.commands.registerCommand('mdv.convertDocument', () => convertDocument(context)),
    vscode.commands.registerCommand('mdv.convertDocumentToMarkdown', () =>
      convertDocumentToMarkdown(context),
    ),
    vscode.workspace.onDidSaveTextDocument((document) => reconvertOnSave(context, document)),
  );
  startDiagnostics(context);
  return {
    extendMarkdownIt: (md: MarkdownItLike) => extendMarkdownIt(md, { cleanFragment, createFragmentEnv }),
  };
}

export function deactivate(): void {}
