/** 결과 창을 열고 메시지를 주고받는다. */
import * as vscode from 'vscode';
import type { FromPanel, ToPanel } from '@mdv/web';

export function openResultPanel(
  context: vscode.ExtensionContext,
  title: string,
  payload: ToPanel,
  options: { background?: boolean } = {},
): Promise<Exclude<FromPanel, { type: 'ready' } | { type: 'error' }>> {
  // background: 보여 줄 것이 없는 작업이다. 편집기의 초점을 가져가지 않고, 끝나면 창을 닫는다
  const column = options.background
    ? { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }
    : vscode.ViewColumn.Beside;
  const panel = vscode.window.createWebviewPanel('mdv.result', title, column, {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
  });
  const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'dist', 'panel.js'));
  const csp = [
    "default-src 'none'",
    `script-src ${panel.webview.cspSource}`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
  ].join('; ');
  panel.webview.html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${title}</title>
<style>body{padding:16px} #stage > svg{max-width:100%;height:auto;border:1px solid #8884;background:#fff} #warnings{font-size:12px}</style>
</head>
<body>
<div id="stage"></div>
<ul id="warnings"></ul>
<script src="${script}"></script>
</body>
</html>`;

  return new Promise((resolve, reject) => {
    const listener = panel.webview.onDidReceiveMessage((message: FromPanel) => {
      if (message.type === 'ready') {
        void panel.webview.postMessage(payload);
      } else if (message.type === 'error') {
        listener.dispose();
        reject(new Error(message.message));
        if (options.background) panel.dispose();
      } else {
        listener.dispose();
        resolve(message);
        if (options.background) panel.dispose();
      }
    });
    panel.onDidDispose(() => {
      listener.dispose();
      reject(new Error('결과 창이 닫힘'));
    });
  });
}
