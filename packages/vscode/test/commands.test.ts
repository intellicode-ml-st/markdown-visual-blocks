// @vitest-environment happy-dom
/**
 * VS Code 어댑터의 변환 흐름. 가짜 vscode 위에서 확장을 켜고 명령을 실행한다.
 * 결과 창의 화면 쪽은 실제 화면 공통부(startPanel)를 돌리고, 가짜가 그 사이의 메시지를 나른다
 */
import MarkdownIt from 'markdown-it';
import { startPanel, type FromPanel, type ToPanel } from '@mdv/web';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { activate } from '../src/extension';
import { DOT_PNG_BASE64, STUB_PNG_BASE64, stubCanvas } from '../../web/test/stub-canvas';
import { fakeContext, host, Range, type FakeDocument } from './fake-vscode';

const F = '```';
const DOC = '/work/내 문서.md';
const TEXT = [
  '# 제목',
  '',
  `${F}mdv`,
  'box 가',
  F,
  '',
  '글',
  '',
  `${F}mdv`,
  'config',
  'font-size: 13',
  F,
  '',
  `${F}mdv`,
  'box 나 -> box 다',
  F,
].join('\n');

/**
 * 실제 결과 창 화면부. 화면부는 전역 window 하나에 귀를 기울이므로 창마다 따로 띄울 수 없다.
 * 그래서 화면 쪽에 줄을 세운다: 메시지 하나가 답을 받아야 다음 메시지를 넘긴다.
 * 확장 쪽의 창들은 동시에 열려 기다리고, 답은 제 창으로 간다
 */
let replyTo: ((message: FromPanel) => void) | undefined;
const queue: { message: ToPanel; reply: (message: FromPanel) => void }[] = [];
let busy = false;
const pump = (): void => {
  if (busy) return;
  const next = queue.shift();
  if (!next) return;
  busy = true;
  replyTo = (message) => {
    busy = false;
    next.reply(message);
    pump();
  };
  window.dispatchEvent(new MessageEvent('message', { data: next.message }));
};
const realPanel = (message: ToPanel, reply: (message: FromPanel) => void): void => {
  queue.push({ message, reply });
  pump();
};

beforeAll(() => {
  stubCanvas();
  document.body.innerHTML = '<div id="stage"></div><ul id="warnings"></ul>';
  startPanel(document, (message) => {
    if (message.type !== 'ready') replyTo?.(message);
  });
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let md: { render(src: string): string };
let doc: FakeDocument;

beforeEach(() => {
  host.reset();
  // 앞의 검사가 답을 받지 못한 채 끝나도 줄이 이어지지 않게 비운다. 실패가 그 검사에 머문다
  queue.length = 0;
  busy = false;
  replyTo = undefined;
  const api = activate(fakeContext() as never);
  // VS Code 의 Markdown 확장이 하는 일: 확장이 돌려준 extendMarkdownIt 를 걸고 문서를 그린다
  md = api.extendMarkdownIt(new MarkdownIt({ html: true })) as unknown as typeof md;
  host.commands.set('markdown.api.render', (d) => md.render((d as FakeDocument).getText()));
  host.panelSide = realPanel;
  doc = host.document(DOC, TEXT);
  host.open(doc);
});

const run = (id: string): Promise<unknown> => Promise.resolve(host.commands.get(id)!());

/** 정해진 시간 안에 끝나지 않으면 이유를 적어 실패한다. 검사 전체의 제한 시간보다 먼저 걸린다 */
const within = <T>(promise: Promise<T>, reason: string, ms = 3000): Promise<T> =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(reason)), ms))]);

describe('GitHub용 변환 명령', () => {
  it('블록마다 SVG 와 PNG 를 쓰고, 블록 자리에 이미지 참조를 넣은 변환본을 만든다', async () => {
    await run('mdv.convertDocumentToMarkdown');

    const converted = host.text('/work/내 문서_converted.md')!;
    expect(converted).toContain('![그림 1](%EB%82%B4%20%EB%AC%B8%EC%84%9C-mdv-1.svg)');
    expect(converted).toContain('![그림 3](%EB%82%B4%20%EB%AC%B8%EC%84%9C-mdv-3.svg)');
    // 설정 블록은 코드 블록으로 남는다
    expect(converted).toContain(`${F}mdv\nconfig\nfont-size: 13\n${F}`);
    expect(host.text('/work/내 문서-mdv-1.svg')).toMatch(/^<svg/);
    expect(Buffer.from(host.files.get('/work/내 문서-mdv-1.png')!).toString('base64')).toBe(STUB_PNG_BASE64);
    expect(host.files.has('/work/내 문서-mdv-2.svg')).toBe(false);
    // 원문은 건드리지 않는다
    expect(doc.getText()).toBe(TEXT);
    expect(host.messages).toEqual([
      {
        level: 'info',
        text: 'MDV: 내 문서_converted.md와 이미지 2개 저장 완료. 이후에는 문서를 저장할 때마다 다시 만든다.',
      },
    ]);
  });

  it('문서 이름이 NFD 여도 저장한 이미지의 이름과 링크가 똑같이 NFC 다 (#65)', async () => {
    const name = '풀린이름'.normalize('NFD');
    host.open(host.document(`/work/${name}.md`, TEXT));
    await run('mdv.convertDocumentToMarkdown');
    const link = encodeURIComponent('풀린이름-mdv-1.svg');
    expect(host.text(`/work/${name}_converted.md`)).toContain(`![그림 1](${link})`);
    expect([...host.files.keys()].filter((path) => path.includes('-mdv-1.'))).toEqual([
      '/work/풀린이름-mdv-1.svg',
      '/work/풀린이름-mdv-1.png',
    ]);
  });

  it('결과 창에는 문서를 그린 HTML 을 보내고, 일이 끝나면 창을 닫는다', async () => {
    await run('mdv.convertDocumentToMarkdown');
    expect(host.panels).toHaveLength(1);
    const [panel] = host.panels;
    expect(panel!.posted.map((m) => m.type)).toEqual(['figures']);
    const sent = panel!.posted[0] as Extract<ToPanel, { type: 'figures' }>;
    // 블록 자리는 내용 첫 줄로 원문과 짝을 짓는다
    expect(sent.html).toContain('data-mdv-line="4"');
    expect(panel!.disposed).toBe(true);
  });

  it('PNG 를 만들지 못한 블록은 SVG 만 쓰고 경고 수에 더한다', async () => {
    stubCanvas('data:,');
    try {
      await run('mdv.convertDocumentToMarkdown');
    } finally {
      stubCanvas();
    }
    expect(host.files.has('/work/내 문서-mdv-1.svg')).toBe(true);
    expect(host.files.has('/work/내 문서-mdv-1.png')).toBe(false);
    expect(host.text('/work/내 문서_converted.md')).toContain('![그림 1]');
    expect(host.messages[0]!.text).toContain('(경고 2건)');
  });

  it('결과 창이 실패를 알리면 아무 파일도 쓰지 않고 오류를 보인다', async () => {
    host.panelSide = (message, reply) => {
      if (message.type === 'figures') reply({ type: 'error', message: '그리지 못함' });
    };
    await run('mdv.convertDocumentToMarkdown');
    expect([...host.files.keys()]).toEqual([]);
    expect(host.messages).toEqual([{ level: 'error', text: 'MDV: GitHub용 변환 실패. 그리지 못함' }]);
  });

  it('Markdown 문서가 아니면 실행하지 않는다', async () => {
    host.open(host.document('/work/a.mdv', 'box 가', 'mdv'));
    await run('mdv.convertDocumentToMarkdown');
    expect(host.panels).toHaveLength(0);
    expect(host.messages[0]!.level).toBe('warning');
  });
});

describe('결과 창 여럿', () => {
  it('두 문서를 동시에 변환해도 저마다 제 그림을 받는다', async () => {
    const other = host.document('/work/다른.md', `${F}mdv\nbox 다른문서\n${F}`);
    const first = run('mdv.convertDocumentToMarkdown');
    host.open(other);
    const second = run('mdv.convertDocumentToMarkdown');
    await within(first, '첫 문서의 결과 창이 답을 받지 못함');
    await within(second, '둘째 문서의 결과 창이 답을 받지 못함');
    expect(host.panels).toHaveLength(2);
    expect(host.text('/work/내 문서-mdv-1.svg')).toContain('가');
    expect(host.text('/work/내 문서-mdv-1.svg')).not.toContain('다른문서');
    expect(host.text('/work/다른-mdv-1.svg')).toContain('다른문서');
    expect(host.messages.map((m) => m.level)).toEqual(['info', 'info']);
  });
});

describe('HTML 변환 명령', () => {
  it('블록을 그림으로 바꾼 HTML 파일 하나를 만든다', async () => {
    await run('mdv.convertDocument');
    const page = host.text('/work/내 문서_converted.html')!;
    expect(page).toContain('<title>내 문서</title>');
    expect(page).toContain('<svg');
    expect(page).not.toContain('box 나 -&gt; box 다</code>');
    expect(host.messages[0]).toEqual({
      level: 'info',
      text: 'MDV: 내 문서_converted.html 저장 완료. 이후에는 문서를 저장할 때마다 다시 만든다.',
    });
  });
});

describe('저장할 때 다시 만들기', () => {
  it('한 번도 변환하지 않은 문서는 저장해도 아무것도 만들지 않는다', async () => {
    await host.save(doc);
    expect(host.panels).toHaveLength(0);
    expect([...host.files.keys()]).toEqual([DOC]);
  });

  it('변환본이 있는 문서는 저장할 때 두 변환본을 차례로 다시 만든다', async () => {
    await run('mdv.convertDocument');
    await run('mdv.convertDocumentToMarkdown');
    host.change(doc, `${TEXT}\n\n바뀐 끝 줄`);
    await host.save(doc);
    expect(host.text('/work/내 문서_converted.md')).toContain('바뀐 끝 줄');
    expect(host.text('/work/내 문서_converted.html')).toContain('바뀐 끝 줄');
    expect(host.messages.filter((m) => m.level === 'status').map((m) => m.text)).toEqual([
      'MDV: 내 문서_converted.html 갱신',
      'MDV: 내 문서_converted.md 갱신',
    ]);
  });

  it('잇따른 저장에서 먼저 시작한 변환이 늦게 끝나도 마지막 내용이 남는다', async () => {
    await run('mdv.convertDocumentToMarkdown');
    // 그림 없이 곧바로 답하는 결과 창. 첫 요청에만 늦게 답한다. 변환본은 그때 읽은 원문 그대로가 된다
    let calls = 0;
    host.panelSide = (message, reply) => {
      const delay = calls++ === 0 ? 200 : 0;
      if (message.type === 'figures')
        setTimeout(() => reply({ type: 'figures', figures: [], lines: [] }), delay);
    };
    host.change(doc, `${TEXT}\n\n첫 저장`);
    const first = host.save(doc);
    // 첫 변환이 원문을 읽고 결과 창에 보낸 뒤에 다시 고친다
    await vi.waitFor(() => expect(host.panels[1]?.posted).toHaveLength(1), { interval: 5 });
    host.change(doc, `${TEXT}\n\n둘째 저장`);
    const second = host.save(doc);
    await Promise.all([first, second]);
    const converted = host.text('/work/내 문서_converted.md')!;
    expect(converted).toContain('둘째 저장');
    expect(converted).not.toContain('첫 저장');
  });
});

describe('빠른 수정 (#70)', () => {
  /** 커서가 있는 줄에 나오는 고침 */
  const actions = (doc: FakeDocument, line: number) =>
    host.codeActions!.provideCodeActions(doc, new Range(line, 0, line, 0), {
      diagnostics: host.diagnostics.get(doc.uri.path) ?? [],
    });
  /** 고침을 문서에 적용한 글 */
  const apply = (doc: FakeDocument, action: ReturnType<typeof actions>[number]): string => {
    const lines = doc.getText().split('\n');
    for (const { range, text } of action.edit!.edits) {
      const line = lines[range.start.line]!;
      lines[range.start.line] = line.slice(0, range.start.character) + text + line.slice(range.end.character);
    }
    return lines.join('\n');
  };
  const old = `> ${F}mdv\n> cols\n>   box #a $이름\n>   box #b 나\n> a -> b\n> ---\n> 이름: 김\n> ${F}`;

  it('옛 표기의 줄에 그 줄의 고침과, 둘 이상이면 모두 고치기를 준다', () => {
    const doc = host.document('/work/old.md', old);
    host.open(doc);
    const found = actions(doc, 4);
    expect(found.map((a) => a.title)).toEqual(['#a -> #b 로 고치기', '이 문서의 옛 표기 모두 고치기 (2줄)']);
    expect(found[0]).toMatchObject({ kind: 'quickfix', isPreferred: true });
    expect(found[0]!.diagnostics!.map((d) => d.code)).toEqual(['MDV1015']);
    expect(apply(doc, found[0]!)).toBe(old.replace('a -> b', '#a -> #b'));
    expect(apply(doc, found[1]!)).toBe(
      old.replace('a -> b', '#a -> #b').replace('이름: 김', () => '$이름 = 김'),
    );
    expect(actions(doc, 1)).toEqual([]);
  });

  it('여러 줄 값의 본문에는 밑줄이 있어도 나오지 않는다. 고칠 줄이 하나면 모두 고치기도 없다', () => {
    const doc = host.document('/work/body.md', `${F}mdv\ntext $설명\n---\n설명: """\n주소: 서울\n"""\n${F}`);
    host.open(doc);
    expect(host.diagnostics.get('/work/body.md')!.map((d) => d.range.start.line)).toContain(4);
    expect(actions(doc, 4)).toEqual([]);
    expect(actions(doc, 3).map((a) => a.title)).toEqual(['$설명 = """ 로 고치기']);
  });

  it('같은 이름을 여러 번 적었으면 위 줄의 고침이 아래 줄도 함께 고친다. 위 줄만 고치면 쓰이는 값이 바뀐다', () => {
    const text = 'text $이름\n---\n이름: 하나\n이름: 둘';
    const doc = host.document('/work/twice.mdv', text, 'mdv');
    host.open(doc);
    const [first] = actions(doc, 2);
    expect(first!.title).toBe('$이름 = 하나 로 고치기 (같은 이름의 아래 1줄도 함께)');
    expect(apply(doc, first!)).toBe('text $이름\n---\n$이름 = 하나\n$이름 = 둘');
    const [second] = actions(doc, 3);
    expect(second!.title).toBe('$이름 = 둘 로 고치기');
    expect(apply(doc, second!)).toBe('text $이름\n---\n이름: 하나\n$이름 = 둘');
  });

  it('밑줄이 아직 갱신되지 않았어도 지금 글로 판단한다. 단독 파일에도 나온다', () => {
    const doc = host.document('/work/one.mdv', 'cols\n  box #a 가\n  box #b 나\na -> b', 'mdv');
    host.open(doc);
    expect(actions(doc, 3)).toHaveLength(1);
    host.change(doc, 'cols\n  box #a 가\n  box #b 나\n#a -> #b');
    expect(actions(doc, 3)).toEqual([]);
  });
});

describe('편집기의 오류 표시', () => {
  it('문서를 열면 경고를 줄에 싣는다', () => {
    const bad = host.document('/work/b.md', `${F}mdv\nbox 가\n없는종류 나\n${F}`);
    host.open(bad);
    const list = host.diagnostics.get('/work/b.md')!;
    expect(list.length).toBeGreaterThan(0);
    expect(list[0]!.source).toBe('mdv');
    expect(list[0]!.range.start.line).toBe(2);
  });

  it('바뀐 내용은 잠잠해진 뒤에 다시 싣는다', async () => {
    vi.useFakeTimers();
    try {
      const bad = host.document('/work/b.md', `${F}mdv\nbox 가\n${F}`);
      host.open(bad);
      expect(host.diagnostics.get('/work/b.md')).toEqual([]);
      host.change(bad, `${F}mdv\nbox 가\n없는종류 나\n${F}`);
      expect(host.diagnostics.get('/work/b.md')).toEqual([]);
      vi.advanceTimersByTime(300);
      expect(host.diagnostics.get('/work/b.md')!.length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('닫은 문서는 표시를 지우고, 기다리던 갱신도 하지 않는다', () => {
    vi.useFakeTimers();
    try {
      const bad = host.document('/work/b.md', `${F}mdv\nbox 가\n없는종류 나\n${F}`);
      host.open(bad);
      host.change(bad, `${F}mdv\nbox 가\n없는종류 다\n${F}`);
      host.close(bad);
      expect(host.diagnostics.has('/work/b.md')).toBe(false);
      vi.advanceTimersByTime(300);
      expect(host.diagnostics.has('/work/b.md')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('블록 이미지 저장 명령', () => {
  it('커서가 있는 블록 하나를 GitHub용 변환과 같은 이름으로 저장한다 (#65)', async () => {
    const name = '풀린이름'.normalize('NFD');
    host.open(host.document(`/work/${name}.md`, TEXT), { line: TEXT.split('\n').length - 2, character: 0 });
    await run('mdv.saveBlockImage');
    expect([...host.files.keys()].filter((path) => path.includes('-mdv-'))).toEqual([
      '/work/풀린이름-mdv-3.svg',
      '/work/풀린이름-mdv-3.png',
    ]);
    expect(host.text('/work/풀린이름-mdv-3.svg')).toMatch(/^<svg/);
  });

  it('경고는 그 블록의 것만 센다', async () => {
    const doc = [`${F}mdv`, 'image ./없음.png', F, `${F}mdv`, 'box 가', F].join('\n');
    for (const line of [1, 4]) {
      host.open(host.document('/work/그림.md', doc), { line, character: 0 });
      await run('mdv.saveBlockImage');
    }
    expect(host.messages.map((m) => m.text)).toEqual([
      'MDV: 그림-mdv-1.svg, 그림-mdv-1.png 저장 완료. (경고 1건)',
      'MDV: 그림-mdv-2.svg, 그림-mdv-2.png 저장 완료.',
    ]);
  });
});

describe('이미지를 찾는 이름 (#74)', () => {
  const PNG = new Uint8Array(Buffer.from(DOT_PNG_BASE64, 'base64'));
  const written = [
    './점%20하나.png',
    './dot.png?v=1',
    './100%.png?v=1',
    './a&b.png',
    './점%20둘.png',
    './a&amp;c.png',
  ];
  const blocks = `cols\n${written.map((w) => `  image ${w}`).join('\n')}`;
  beforeEach(() => {
    for (const name of ['점 하나.png', 'dot.png', '100%.png', 'a&b.png', '점%20둘.png', 'a&amp;c.png'])
      host.files.set(`/work/${name}`, PNG);
  });

  it('문서 변환은 주소처럼 적은 이미지를 자료로 바꿔 결과 창에 보낸다', async () => {
    host.open(host.document('/work/그림.md', `${F}mdv\n${blocks}\n${F}\n\n![](./dot.png?v=1)`));
    await run('mdv.convertDocument');
    const sent = host.panels[0]!.posted[0] as Extract<ToPanel, { type: 'convert' }>;
    expect(sent.html.match(/<img src="data:image\/png;base64,/g)).toHaveLength(7);
  });

  it('단독 파일 빌드와 추정 측정으로 저장한 블록에도 들어간다', async () => {
    host.panelSide = (_message, reply) => reply({ type: 'error', message: '그리지 못함' });
    host.open(host.document('/work/하나.mdv', blocks, 'mdv'));
    await run('mdv.buildFile');
    host.open(host.document('/work/그림.md', `${F}mdv\n${blocks}\n${F}`), { line: 1, character: 0 });
    await run('mdv.saveBlockImage');
    for (const path of ['/work/하나.svg', '/work/그림-mdv-1.svg'])
      expect(host.text(path)!.match(/<image href="data:image\/png/g), path).toHaveLength(6);
  });

  it('편집기는 단독 파일의 로컬 이미지에 밑줄을 긋지 않는다', () => {
    host.open(host.document('/work/하나.mdv', blocks, 'mdv'));
    expect(host.diagnostics.get('/work/하나.mdv')).toEqual([]);
  });
});

describe('아직 검사하지 않은 흐름', () => {
  it.todo('단독 파일 빌드: .mdv 파일을 결과 창에 보이고 SVG 와 PNG 를 쓴다 (buildFile)');
  it.todo('미리보기 스크립트: 미리보기가 바뀔 때 블록을 다시 그린다 (preview-entry)');
});

describe('VS Code 문법 안내', () => {
  it('등록한 완성기가 MDV 블록과 단독 파일에서 예제와 교체 범위를 돌려준다', () => {
    const complete = host.completions!.provideCompletionItems;
    const md = host.document(DOC, ['bo', F + 'mdv', '  bo', F].join('\n'));
    expect(complete(md, { line: 0, character: 2 })).toBeUndefined();
    expect(complete(md, { line: 2, character: 4 })).toContainEqual(
      expect.objectContaining({
        label: 'box',
        insertText: 'box',
        documentation: 'box #auth 인증',
        range: new Range(2, 2, 2, 4),
      }),
    );
    const file = host.document('a.mdv', 'box {font-s}', 'mdv');
    expect(complete(file, { line: 0, character: 11 })).toMatchObject([{ insertText: 'font-size: ' }]);
  });
});

it('VS Code가 뒤바뀐 철자도 걸러 내지 않도록 원래 토큰으로 검색하고 전체 이름만 바꾼다', () => {
  const doc = host.document('a.mdv', 'style done {fill:red}\nbox .dnoe 설계', 'mdv');
  expect(host.completions!.provideCompletionItems(doc, { line: 1, character: 9 })).toMatchObject([
    {
      filterText: '.dnoe',
      label: '.done',
      insertText: '.done',
      range: new Range(1, 4, 1, 9),
    },
  ]);
});
