/**
 * 한 번 실행: 창 없이 브라우저로 그려 캡처와 결과 요약을 얻는다.
 * 설치된 Chrome 을 띄워 개발자 도구의 통신으로 다룬다. 추가 라이브러리를 쓰지 않는다 (가정 A10).
 * 화면이 다 그렸다는 표시를 남길 때까지 기다리고, 시간 안에 표시가 없으면 실패다 (R018).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PreviewResult } from './summary';

const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

/** 쓸 브라우저의 실행 파일. MDV_CHROME 으로 정할 수 있다 */
export function findChrome(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.MDV_CHROME) return existsSync(env.MDV_CHROME) ? env.MDV_CHROME : undefined;
  return CANDIDATES.find((path) => existsSync(path));
}

export interface Capture {
  result: PreviewResult;
  /** PNG. 다 그리지 못했으면 없다 */
  png?: Buffer;
}

interface Session {
  send(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): void;
}

function connect(address: string): Promise<Session> {
  return new Promise((ready, failed) => {
    const socket = new WebSocket(address);
    let id = 0;
    const pending = new Map<number, (message: Record<string, unknown>) => void>();
    socket.onerror = () => failed(new Error('브라우저에 연결하지 못했다'));
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: Record<string, unknown> };
      if (message.id === undefined) return;
      pending.get(message.id)?.(message.result ?? {});
      pending.delete(message.id);
    };
    socket.onopen = () =>
      ready({
        send: (method, params = {}) =>
          new Promise((resolve) => {
            pending.set(++id, resolve);
            socket.send(JSON.stringify({ id, method, params }));
          }),
        close: () => socket.close(),
      });
  });
}

const WIDTH = 900;
const POLL_MS = 100;

/** url 의 화면을 그려 결과를 얻는다. timeoutMs 안에 다 그리지 못하면 result.done 이 false 다 */
export async function capture(chrome: string, url: string, timeoutMs: number): Promise<Capture> {
  const profile = mkdtempSync(join(tmpdir(), 'mdv-preview-'));
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      `--window-size=${WIDTH},800`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const deadline = Date.now() + timeoutMs;
  try {
    const browser = await new Promise<string>((ready, failed) => {
      let text = '';
      const timer = setTimeout(() => failed(new Error('브라우저가 뜨지 않았다')), timeoutMs);
      child.stderr.on('data', (chunk: Buffer) => {
        text += chunk.toString();
        const found = /DevTools listening on (ws:\/\/\S+)/.exec(text);
        if (!found?.[1]) return;
        clearTimeout(timer);
        ready(found[1]);
      });
      child.once('exit', () => failed(new Error('브라우저가 바로 끝났다')));
      child.once('error', failed);
    });
    const port = new URL(browser).port;
    const pages = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
      type: string;
      webSocketDebuggerUrl: string;
    }[];
    const page = pages.find((entry) => entry.type === 'page');
    if (!page) throw new Error('브라우저에 화면이 없다');
    const session = await connect(page.webSocketDebuggerUrl);
    try {
      await session.send('Page.enable');
      await session.send('Page.navigate', { url });
      const read = async (): Promise<PreviewResult | undefined> => {
        const answer = await session.send('Runtime.evaluate', {
          expression: "document.getElementById('mdv-preview-result')?.textContent ?? ''",
          returnByValue: true,
        });
        const value = (answer.result as { value?: string } | undefined)?.value;
        try {
          return value ? (JSON.parse(value) as PreviewResult) : undefined;
        } catch {
          return undefined;
        }
      };
      let result = await read();
      while (!result?.done && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        result = await read();
      }
      const empty: PreviewResult = { done: false, blocks: 0, figures: 0, warnings: [], errors: [], height: 0 };
      if (!result?.done) return { result: result ?? empty };
      const shot = await session.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: WIDTH, height: Math.max(1, result.height), scale: 1 },
      });
      return { result, png: Buffer.from(String(shot.data ?? ''), 'base64') };
    } finally {
      session.close();
    }
  } finally {
    // 여기서 띄운 브라우저만 끝낸다
    child.kill();
    await new Promise((resolve) => (child.exitCode === null ? child.once('exit', resolve) : resolve(undefined)));
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
