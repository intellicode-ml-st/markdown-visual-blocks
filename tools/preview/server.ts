/**
 * 개발용 미리보기의 서버 (ADR-026). 문서와 그 폴더의 이미지를 읽어 주고 파일의 변화를 알린다.
 * 그리는 일은 하지 않는다. 엔진과 화면 공통부를 부르지 않는다.
 * 이 PC 안에서만 듣는다 (AD-CON012).
 */
import { readFileSync, watch } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname } from 'node:path';
import { contentType, resolveInside } from './files';

export const HOST = '127.0.0.1';

export interface Preview {
  url: string;
  close(): Promise<void>;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 미리보기 화면의 틀. 상대 경로의 이미지는 /files/ 아래에서 찾는다 */
export function pageHtml(title: string, script: string): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<base href="/files/">
<title>${escapeHtml(title)} - 개발용 미리보기</title>
<style>
body { margin: 0; background: #ffffff; color: #222222; font: 16px/1.7 system-ui, sans-serif; }
#mdv-preview-note { margin: 0; padding: 6px 24px; background: #fff8c5; border-bottom: 1px solid #d4a72c; font-size: 13px; }
main { box-sizing: content-box; max-width: 800px; margin: 0 auto; padding: 24px 24px 64px; overflow-wrap: break-word; }
h1, h2, h3, h4 { line-height: 1.3; margin: 1.6em 0 0.6em; }
h1, h2 { padding-bottom: 0.3em; border-bottom: 1px solid #d8dee4; }
code { font: 0.875em/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: rgba(127, 127, 127, 0.15); padding: 1px 4px; border-radius: 3px; }
pre { background: #f6f8fa; padding: 12px 14px; border-radius: 6px; overflow: auto; }
pre code { background: none; padding: 0; }
blockquote { margin: 0; padding-left: 14px; border-left: 4px solid #d0d7de; color: #57606a; }
table { border-collapse: collapse; }
th, td { border: 1px solid #d0d7de; padding: 6px 12px; }
img { max-width: 100%; }
</style>
</head>
<body>
<p id="mdv-preview-note">개발용 화면입니다. VS Code나 Obsidian의 화면과 다를 수 있습니다. 여기서 보이는 것은 완료의 기준이 아닙니다.</p>
<main id="mdv-preview-doc"></main>
<script type="application/json" id="mdv-preview-result">{"done":false}</script>
<script>${script.replace(/<\/script/g, '<\\/script')}</script>
</body>
</html>
`;
}

/** 문서 하나를 내주는 서버를 띄운다. 빈 포트를 골라 쓴다 */
export function startPreview(file: string, script: string): Promise<Preview> {
  const root = dirname(file);
  const name = basename(file);
  const listeners = new Set<ServerResponse>();

  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    const send = (status: number, type: string, body: string | Buffer): void => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      response.end(body);
    };
    if (request.method !== 'GET') return send(405, 'text/plain; charset=utf-8', '읽기만 한다');
    if (path === '/') return send(200, 'text/html; charset=utf-8', pageHtml(name, script));
    if (path === '/doc') {
      try {
        const text = readFileSync(file, 'utf8');
        return send(200, 'application/json; charset=utf-8', JSON.stringify({ name, text }));
      } catch {
        return send(404, 'text/plain; charset=utf-8', '문서를 읽지 못했다');
      }
    }
    if (path === '/events') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      response.write(': 연결됨\n\n');
      listeners.add(response);
      request.on('close', () => listeners.delete(response));
      return;
    }
    if (path.startsWith('/files/')) {
      const found = resolveInside(root, path.slice('/files/'.length));
      const type = found && contentType(found);
      if (!found || !type) return send(404, 'text/plain; charset=utf-8', '내줄 수 없는 경로');
      return send(200, type, readFileSync(found));
    }
    send(404, 'text/plain; charset=utf-8', '없는 경로');
  });

  // 저장 한 번에 알림이 여러 번 오므로 모아서 한 번만 알린다
  let timer: NodeJS.Timeout | undefined;
  const watcher = watch(root, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => listeners.forEach((listener) => listener.write('data: changed\n\n')), 50);
  });

  return new Promise((ready, failed) => {
    server.once('error', failed);
    server.listen(0, HOST, () => {
      const { port } = server.address() as AddressInfo;
      ready({
        url: `http://${HOST}:${port}/`,
        close: () =>
          new Promise((done) => {
            clearTimeout(timer);
            watcher.close();
            listeners.forEach((listener) => listener.end());
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}
