import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contentType, resolveInside } from './files';
import { main, parseArgs } from './main';
import { HOST, startPreview, type Preview } from './server';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
let base: string;
let docs: string;
let preview: Preview;

beforeAll(async () => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-preview-test-')));
  docs = join(base, 'docs');
  mkdirSync(join(docs, 'assets'), { recursive: true });
  writeFileSync(join(docs, 'a.md'), '# 문서\n\n```mdv\nbox 가\n```\n');
  writeFileSync(join(docs, 'assets', 'fig.png'), PNG);
  writeFileSync(join(docs, 'note.txt'), '이미지가 아닌 것');
  writeFileSync(join(base, 'secret.png'), PNG);
  symlinkSync(join(base, 'secret.png'), join(docs, 'assets', 'link.png'));
  preview = await startPreview(join(docs, 'a.md'), 'window.x = "</script>";');
});
afterAll(async () => {
  await preview.close();
  rmSync(base, { recursive: true, force: true });
});

describe('내줄 파일의 경로 (R017)', () => {
  it('문서의 폴더 아래의 파일은 찾는다', () => {
    expect(resolveInside(docs, 'assets/fig.png')).toBe(join(docs, 'assets', 'fig.png'));
    expect(resolveInside(docs, 'assets/../assets/fig.png')).toBe(join(docs, 'assets', 'fig.png'));
  });
  it.each(['../secret.png', '..%2Fsecret.png', 'assets/../../secret.png', '/../secret.png', '%2e%2e/secret.png'])(
    '폴더를 벗어나는 경로는 거절한다: %s',
    (path) => expect(resolveInside(docs, path)).toBeUndefined(),
  );
  it('밖을 가리키는 링크를 따라가지 않는다', () => {
    expect(resolveInside(docs, 'assets/link.png')).toBeUndefined();
  });
  it('없는 파일, 깨진 인코딩, 폴더 자신은 거절한다', () => {
    expect(resolveInside(docs, 'none.png')).toBeUndefined();
    expect(resolveInside(docs, '%E0%A4%A')).toBeUndefined();
    expect(resolveInside(docs, '')).toBeUndefined();
  });
  it('이미지 말고는 형식이 없다', () => {
    expect(contentType('a/b.PNG')).toBe('image/png');
    expect(contentType('a/b.md')).toBeUndefined();
    expect(contentType('a/b')).toBeUndefined();
  });
});

describe('서버 (AD-CON012)', () => {
  const get = (path: string, init?: RequestInit): Promise<Response> => fetch(preview.url.replace(/\/$/, '') + path, init);

  it('이 PC 안의 주소에서만 듣는다', () => {
    expect(new URL(preview.url).hostname).toBe(HOST);
    expect(HOST).toBe('127.0.0.1');
  });
  it('화면을 내주고, 넣은 스크립트가 화면을 깨지 못한다', async () => {
    const html = await (await get('/')).text();
    expect(html).toContain('id="mdv-preview-doc"');
    expect(html).toContain('개발용 화면입니다');
    expect(html).toContain('"<\\/script>"');
  });
  it('문서의 원문과 이름을 내준다', async () => {
    expect(await (await get('/doc')).json()).toEqual({ name: 'a.md', text: '# 문서\n\n```mdv\nbox 가\n```\n' });
  });
  it('폴더 아래의 이미지를 내준다', async () => {
    const response = await get('/files/assets/fig.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await response.arrayBuffer()).equals(PNG)).toBe(true);
  });
  it.each(['/files/..%2Fsecret.png', '/files/assets/link.png', '/files/note.txt', '/files/a.md', '/other'])(
    '내주지 않는다: %s',
    async (path) => expect((await get(path)).status).toBe(404),
  );
  it('읽기만 받는다', async () => {
    expect((await get('/doc', { method: 'POST', body: 'x' })).status).toBe(405);
  });
  it('폴더의 파일이 바뀌면 알린다', async () => {
    const response = await get('/events');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = decoder.decode((await reader.read()).value);
    writeFileSync(join(docs, 'a.md'), '# 문서\n\n```mdv\nbox 나\n```\n');
    const until = Date.now() + 3000;
    while (!text.includes('data: changed') && Date.now() < until) text += decoder.decode((await reader.read()).value);
    await reader.cancel();
    expect(text).toContain('data: changed');
  });
});

describe('명령', () => {
  it('인자를 읽는다', () => {
    expect(parseArgs(['a.md'])).toMatchObject({ once: undefined, timeoutMs: 20000 });
    expect(parseArgs(['a.md', '--once', 'out', '--timeout', '3'])).toMatchObject({ timeoutMs: 3000 });
    expect(parseArgs(['a.md', '--once', 'out'])!.once).toMatch(/out$/);
  });
  it.each([[[]], [['--once', 'out']], [['a.md', 'b.md']], [['a.md', '--once']], [['a.md', '--nope']], [['a.md', '--timeout', '0']], [['a.md', '--timeout', 'x']]])(
    '쓰임새가 틀리면 받지 않는다: %j',
    (args) => expect(parseArgs(args)).toBeUndefined(),
  );
  it('쓰임새가 틀리거나 문서가 없으면 종료 코드 2', async () => {
    expect(await main([], '')).toBe(2);
    expect(await main([join(docs, 'none.md')], '')).toBe(2);
    expect(await main([docs], '')).toBe(2);
  });
});
