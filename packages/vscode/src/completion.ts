import * as vscode from 'vscode';
import { completeAt } from '@mdv/markdown';

export function registerCompletions(): vscode.Disposable {
  const kinds = {
    keyword: vscode.CompletionItemKind.Keyword,
    attribute: vscode.CompletionItemKind.Property,
    value: vscode.CompletionItemKind.Value,
  };
  return vscode.languages.registerCompletionItemProvider(
    ['markdown', 'mdv'],
    {
      provideCompletionItems(document, position) {
        const { line, character } = position;
        const result = completeAt(document.getText(), line, character, document.languageId === 'mdv');
        if (!result) return;
        const range = new vscode.Range(line, result.start, line, result.end);
        return result.items.map(({ label, kind, insert, example }) => {
          const item = new vscode.CompletionItem(label, kinds[kind]);
          item.insertText = insert;
          item.range = range;
          item.detail = 'MDV · ' + example.split('\n')[0];
          item.documentation = example;
          return item;
        });
      },
    },
    '{',
    ',',
    ':',
    '/',
    '@',
  );
}
