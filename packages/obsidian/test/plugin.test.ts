// @vitest-environment happy-dom
/**
 * Obsidian 플러그인의 변환 흐름과 블록 처리기. 가짜 obsidian 위에서 플러그인을 켜고 명령을 실행한다.
 * 변환은 실제 화면 공통부로 그린다. PNG 를 만드는 캔버스만 흉내 낸다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MdvPlugin, { UNMATCHED_ID } from '../src/main';
import { DOT_PNG_BASE64, STUB_PNG_BASE64, stubCanvas } from '../../web/test/stub-canvas';
import { fakeApp, Notice, type FakeApp } from './fake-obsidian';

const F = '```';
/** 변환 한 번은 약 0.4초다. 부하가 큰 곳에서도 흔들리지 않게 넉넉히 기다린다 */
const WAIT = { timeout: 3000 };
const DOC = '노트/내 문서.md';
const TEXT = [
  '# 제목',
  '',
  `${F}mdv`,
  'box 가',
  F,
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

let app: FakeApp;
let plugin: MdvPlugin;

beforeEach(() => {
  stubCanvas();
  Notice.shown = [];
  app = fakeApp();
  plugin = new MdvPlugin(app as never, {} as never);
  started = [];
  conversions = { html: 0, md: 0 };
  // 시작된 일(변환본 확인, 변환)을 모두 모은다. 인스턴스에 덮어쓰므로 플러그인 안의 호출도 여기를 지난다
  const target = plugin as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const [name, kind] of [
    ['convert', 'html'],
    ['convertToMarkdown', 'md'],
  ] as const) {
    // 감싸는 메서드 이름이 바뀌면 여기서 바로 알린다
    if (typeof target[name] !== 'function')
      throw new Error(`플러그인에 ${name} 이 없음. 검사의 감싸기를 고칠 것`);
    const original = target[name].bind(plugin);
    target[name] = (...args) => {
      conversions[kind]++;
      return track(original(...args));
    };
  }
  const exists = app.vault.adapter.exists;
  app.vault.adapter.exists = (path: string) => track(exists(path));
  plugin.onload();
  app.open(DOC, TEXT);
});

let started: Promise<unknown>[];
let conversions: { html: number; md: number };
const track = <T>(promise: Promise<T>): Promise<T> => {
  started.push(promise);
  return promise;
};
/** 시작된 일이 모두 끝나고, 그 뒤로 새 일이 생기지 않을 때까지 기다린다 */
async function idle(): Promise<void> {
  for (;;) {
    const count = started.length;
    await Promise.allSettled(started);
    await new Promise((r) => setTimeout(r, 0));
    if (started.length === count) return;
  }
}
afterEach(() => {
  plugin.unload();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const run = (id: string): boolean =>
  (plugin as unknown as { runCommand(id: string): boolean }).runCommand(id);
const text = (path: string): string | undefined => {
  const value = app.files.get(path);
  return typeof value === 'string' ? value : undefined;
};

describe('GitHub용 변환 명령', () => {
  it('블록마다 SVG 와 PNG 를 쓰고, 블록 자리에 이미지 참조를 넣은 변환본을 만든다', async () => {
    expect(run('convert-document-markdown')).toBe(true);
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);

    const converted = text('노트/내 문서_converted.md')!;
    expect(converted).toContain('![그림 1](%EB%82%B4%20%EB%AC%B8%EC%84%9C-mdv-1.svg)');
    expect(converted).toContain('![그림 3](%EB%82%B4%20%EB%AC%B8%EC%84%9C-mdv-3.svg)');
    expect(converted).toContain(`${F}mdv\nconfig\nfont-size: 13\n${F}`);
    expect(text('노트/내 문서-mdv-1.svg')).toMatch(/^<svg/);
    const png = app.files.get('노트/내 문서-mdv-1.png') as ArrayBuffer;
    expect(Buffer.from(png).toString('base64')).toBe(STUB_PNG_BASE64);
    expect(app.files.has('노트/내 문서-mdv-2.svg')).toBe(false);
    expect(text(DOC)).toBe(TEXT);
    expect(Notice.shown).toEqual([
      'MDV: 노트/내 문서_converted.md와 이미지 2개 저장 완료. 이후에는 문서가 바뀔 때마다 다시 만든다.',
    ]);
  });

  it('문서 이름이 NFD 여도 저장한 이미지의 이름과 링크가 똑같이 NFC 다 (#65)', async () => {
    const [folder, name] = ['노트'.normalize('NFD'), '풀린이름'.normalize('NFD')];
    app.open(`${folder}/${name}.md`, TEXT);
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    const link = encodeURIComponent('풀린이름-mdv-1.svg');
    expect(text(`${folder}/${name}_converted.md`)).toContain(`![그림 1](${link})`);
    expect([...app.files.keys()].filter((path) => path.includes('-mdv-1.'))).toEqual([
      `${folder}/풀린이름-mdv-1.svg`,
      `${folder}/풀린이름-mdv-1.png`,
    ]);
  });

  it('PNG 를 만들지 못한 블록은 SVG 만 쓰고, 변환본은 끝까지 만든다', async () => {
    stubCanvas('data:,');
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    expect(app.files.has('노트/내 문서-mdv-1.svg')).toBe(true);
    expect(app.files.has('노트/내 문서-mdv-1.png')).toBe(false);
    expect(text('노트/내 문서_converted.md')).toContain('![그림 1]');
    expect(Notice.shown[0]).toContain('(경고 2건)');
  });

  it('Markdown 문서가 열려 있지 않으면 명령을 쓸 수 없다', () => {
    app.open('그림.png', '');
    expect(run('convert-document-markdown')).toBe(false);
  });
});

describe('블록 이미지 저장 명령 (#72)', () => {
  const SAVE = 'save-block-image';
  const images = (): string[] => [...app.files.keys()].filter((path) => path !== DOC);
  /** 0부터 세는 줄에 커서를 두고 저장한 뒤, 뜬 안내를 돌려준다 */
  const save = async (line: number, doc = TEXT): Promise<string> => {
    const before = Notice.shown.length;
    app.cursor(DOC, doc, line);
    expect(run(SAVE)).toBe(true);
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(before + 1), WAIT);
    return Notice.shown[before]!;
  };

  it.each([
    ['여는 울타리', 11],
    ['내용', 12],
    ['닫는 울타리', 13],
  ])('커서가 %s 줄에 있으면 그 블록만 저장한다', async (_, line) => {
    expect(await save(line)).toBe('MDV: 내 문서-mdv-3.svg, 내 문서-mdv-3.png 저장 완료.');
    expect(images()).toEqual(['노트/내 문서-mdv-3.svg', '노트/내 문서-mdv-3.png']);
    const png = app.files.get('노트/내 문서-mdv-3.png') as ArrayBuffer;
    expect(Buffer.from(png).toString('base64')).toBe(STUB_PNG_BASE64);
    expect(text(DOC)).toBe(TEXT);
  });

  it('GitHub용 변환이 만드는 그림과 글자 단위로 같다', async () => {
    await save(12);
    const saved = text('노트/내 문서-mdv-3.svg');
    app.files.delete('노트/내 문서-mdv-3.svg');
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(2), WAIT);
    expect(saved).toMatch(/^<svg/);
    expect(text('노트/내 문서-mdv-3.svg')).toBe(saved);
  });

  it('커서가 블록 밖이면 알리기만 한다', async () => {
    for (const line of [0, 5, 10]) expect(await save(line)).toBe('MDV: 커서가 mdv 블록 안에 있어야 함.');
    expect(images()).toEqual([]);
  });

  const NO_FIGURE = '설정, 숨긴 정의, 도움말 블록에는 그림이 없음.';
  it.each([
    ['설정', [`${F}mdv`, 'config', 'font-size: 13', F], NO_FIGURE],
    ['모르는 줄이 든 설정', [`${F}mdv`, 'config', '모름: 1', F], NO_FIGURE],
    ['숨긴 정의', [`${F}mdv`, 'define 틀', 'hide: yes', 'box 가', F], NO_FIGURE],
    ['이미지가 없는 숨긴 정의', [`${F}mdv`, 'define 틀', 'hide: yes', 'image ./없음.png', F], NO_FIGURE],
    ['도움말', [`${F}mdv`, '/help', F], NO_FIGURE],
    [
      'HTML 안의',
      ['<div>', `${F}mdv`, 'box 가', F, '</div>'],
      'HTML 안처럼 블록으로 그려지지 않는 자리에 있음.',
    ],
    ['오류', [`${F}mdv`, 'use 없는정의', F], /^오류 MDV4006 .*없는정의/],
  ])('%s 블록이면 이유를 알리고 파일을 만들지 않는다', async (_, doc, reason) => {
    const head = 'MDV: 이미지를 만들 수 없음. ';
    const notice = await save(2, doc.join('\n'));
    expect(notice.slice(0, head.length)).toBe(head);
    if (typeof reason === 'string') expect(notice.slice(head.length)).toBe(reason);
    else expect(notice.slice(head.length)).toMatch(reason);
    expect(images()).toEqual([]);
  });

  it('아직 저장하지 않은 편집이 그림에 들어간다', async () => {
    await save(12, TEXT.replace('box 다', 'box 방금적음'));
    expect(text('노트/내 문서-mdv-3.svg')).toContain('방금적음');
    expect(text(DOC)).toBe(TEXT);
  });

  it('다시 저장하면 덮어쓴다', async () => {
    await save(12);
    await save(12, TEXT.replace('box 다', 'box 두번째'));
    expect(images()).toEqual(['노트/내 문서-mdv-3.svg', '노트/내 문서-mdv-3.png']);
    expect(text('노트/내 문서-mdv-3.svg')).toContain('두번째');
  });

  it('PNG 는 저장한 SVG 로 하나만 만든다', async () => {
    const drawn: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null;
        set src(url: string) {
          drawn.push(decodeURIComponent(url.slice(url.indexOf(',') + 1)));
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    await save(12);
    expect(drawn).toEqual([text('노트/내 문서-mdv-3.svg')]);
  });

  it('저장하는 동안 다른 블록을 잇따라 저장해도 빠뜨리지 않는다', async () => {
    for (const line of [12, 3, 12]) {
      app.cursor(DOC, TEXT, line);
      run(SAVE);
    }
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(3), WAIT);
    expect(
      images()
        .filter((path) => path.endsWith('.svg'))
        .sort(),
    ).toEqual(['노트/내 문서-mdv-1.svg', '노트/내 문서-mdv-3.svg']);
  });

  it('GitHub용 변환이 도는 동안 저장한 새 그림을 변환이 옛 그림으로 덮지 않는다 (#78 리뷰)', async () => {
    // 변환이 옛 글을 읽은 뒤, 첫 파일을 쓰려는 때에 멈춰 둔다. 저장이 기다리지 않고 끝나면 그 뒤에 풀린다
    const write = app.vault.adapter.write;
    let held = false;
    vi.spyOn(app.vault.adapter, 'write').mockImplementation(async (path, data) => {
      if (!held) {
        held = true;
        await new Promise((r) => setTimeout(r, 900));
      }
      return write(path, data);
    });
    run('convert-document-markdown');
    await vi.waitFor(() => expect(held).toBe(true), { ...WAIT, interval: 5 });
    app.cursor(DOC, TEXT.replace('box 다', 'box 새로'), 12);
    run(SAVE);
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(2), WAIT);
    expect(text('노트/내 문서-mdv-3.svg')).toContain('새로');
    expect(text('노트/내 문서_converted.md')).toContain('-mdv-3.svg');
  });

  it('기다리던 변환이 나중에 돌아도, 다른 탭에 열어 둔 노트의 저장하지 않은 글을 쓴다 (#78 리뷰)', async () => {
    const edited = TEXT.replace('box 다', 'box 새로');
    run('convert-document-markdown');
    run('convert-document-markdown');
    app.edit(DOC, edited); // 파일은 아직 옛 글이고, 이 노트는 활성 화면이 아니다
    app.cursor(DOC, edited, 12);
    run(SAVE);
    await idle();
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(3), WAIT);
    expect(conversions.md).toBe(2);
    expect(text('노트/내 문서-mdv-3.svg')).toContain('새로');
  });

  it('여럿이 겹쳐도 한 노트의 그림은 한 번에 하나씩 그린다 (#78 리뷰)', async () => {
    const inner = plugin as unknown as { capture(...args: unknown[]): Promise<unknown> };
    const capture = inner.capture.bind(plugin);
    let [started, now, most] = [0, 0, 0];
    inner.capture = async (...args) => {
      most = Math.max(most, ++now);
      // 첫 저장이 도는 동안 변환을 하나 더 시작한다. 둘째 저장은 아직 기다린다
      if (++started === 2) run('convert-document-markdown');
      return capture(...args).finally(() => now--);
    };
    run('convert-document-markdown');
    for (const line of [3, 12]) {
      app.cursor(DOC, TEXT, line);
      run(SAVE);
    }
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(4), WAIT);
    expect([started, most]).toEqual([4, 1]);
  });

  it('앞의 변환이 실패해도 저장은 된다', async () => {
    vi.spyOn(app.vault.adapter, 'write').mockRejectedValueOnce(new Error('쓰기 금지'));
    run('convert-document-markdown');
    expect(await save(12)).toContain('변환 실패');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(2), WAIT);
    expect(Notice.shown[1]).toContain('저장 완료');
  });

  it('PNG 를 만들지 못하면 SVG 만 저장하고 알린다', async () => {
    stubCanvas('data:,');
    expect(await save(12)).toMatch(/^MDV: 내 문서-mdv-3\.svg 저장 완료, PNG 생성 실패\. .*캔버스/);
    expect(images()).toEqual(['노트/내 문서-mdv-3.svg']);
  });

  it('파일을 쓰지 못하면 알린다', async () => {
    vi.spyOn(app.vault.adapter, 'write').mockRejectedValue(new Error('쓰기 금지'));
    expect(await save(12)).toBe('MDV: 블록 이미지 저장 실패. 쓰기 금지');
  });

  it('경고는 그 블록의 것만 센다', async () => {
    const doc = [`${F}mdv`, 'image ./없음.png', F, `${F}mdv`, 'box 가', F].join('\n');
    expect(await save(1, doc)).toContain('(경고 1건)');
    expect(await save(4, doc)).not.toContain('경고');
  });

  it('편집 중인 Markdown 노트가 없으면 명령을 쓸 수 없다', () => {
    expect(run(SAVE)).toBe(false); // 읽기 화면
    app.cursor(null, TEXT, 12);
    expect(run(SAVE)).toBe(false);
    app.cursor('노트/판.canvas', TEXT, 12);
    expect(run(SAVE)).toBe(false);
  });
});

describe('HTML 변환 명령', () => {
  it('블록을 그림으로 바꾼 HTML 파일 하나를 만든다', async () => {
    run('convert-document');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    const page = text('노트/내 문서_converted.html')!;
    expect(page).toContain('<title>내 문서</title>');
    expect(page).toContain('<svg');
    expect(Notice.shown[0]).toBe(
      'MDV: 노트/내 문서_converted.html 저장 완료. 이후에는 문서가 바뀔 때마다 다시 만든다.',
    );
  });
});

describe('문서가 바뀔 때 다시 만들기', () => {
  /** 바뀜 알림 뒤 잠잠해지는 시간(1.5초)을 건너뛴다. 변환 자체는 실제 시간으로 돈다 */
  const modifyAndSettle = (path: string, content: string): void => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    app.modify(path, content);
    vi.advanceTimersByTime(1500);
    vi.useRealTimers();
  };

  it('한 번도 변환하지 않은 문서는 바뀌어도 아무것도 만들지 않는다', async () => {
    modifyAndSettle(DOC, `${TEXT}\n\n끝 줄`);
    await idle();
    expect(conversions).toEqual({ html: 0, md: 0 });
    expect([...app.files.keys()]).toEqual([DOC]);
  });

  it('변환본이 있는 문서는 잠잠해진 뒤 다시 만들고, 안내는 띄우지 않는다', async () => {
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    modifyAndSettle(DOC, `${TEXT}\n\n바뀐 끝 줄`);
    await idle();
    expect(text('노트/내 문서_converted.md')).toContain('바뀐 끝 줄');
    expect(Notice.shown).toHaveLength(1);
  });

  it('다른 노트를 편집 중이어도 그 노트의 글이 섞이지 않는다 (#78 리뷰)', async () => {
    app.files.set('노트/내 문서_converted.md', '이전');
    app.edit('노트/다른 문서.md', TEXT.replace('box 가', 'box 엉뚱'));
    modifyAndSettle(DOC, TEXT.replace('box 가', 'box 새로'));
    await idle();
    expect(conversions.md).toBe(1);
    expect(text('노트/내 문서-mdv-1.svg')).toContain('>새로<');
  });

  it('저장 전 화면 갱신은 HTML 변환 타이머를 앞당기지 않는다', async () => {
    const target = '노트/내 문서_converted.html';
    app.files.set(target, '이전');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    app.edit(DOC, TEXT + '\n\n새 본문');
    app.modify(DOC, TEXT + '\n\n새 본문'); // 편집기의 글이 저장됨
    vi.advanceTimersByTime(1499);
    expect(conversions.html).toBe(0);
    vi.advanceTimersByTime(1);
    vi.useRealTimers();
    await idle();
    expect(conversions.html).toBe(1);
    expect(text(target)).toContain('새 본문');
    expect(Notice.shown).toHaveLength(0);
  });

  it('잠잠해지기 전에 또 바뀌면 한 번만 다시 만든다', async () => {
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    const writes = vi.spyOn(app.vault.adapter, 'write');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    app.modify(DOC, `${TEXT}\n\n하나`);
    vi.advanceTimersByTime(1000);
    app.modify(DOC, `${TEXT}\n\n둘`);
    vi.advanceTimersByTime(1500);
    vi.useRealTimers();
    await idle();
    expect(text('노트/내 문서_converted.md')).toContain('둘');
    // 명령 한 번과 다시 만들기 한 번. 쓰기는 그림 2개의 SVG 와 변환본 하나
    expect(conversions.md).toBe(2);
    expect(writes).toHaveBeenCalledTimes(3);
  });

  it('변환하는 동안 문서가 바뀌고 명령을 또 실행해도, 마지막 내용으로 끝나고 명령의 안내가 뜬다', async () => {
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    // 자동 변환의 변환본 쓰기를 늦춘다(원문은 이미 읽은 뒤다). 다른 변환이 변환본을 쓰러 오면,
    // 또는 0.6초가 지나면 쓴다. 순서를 지키지 않으면 늦은 자동 변환이 명령의 결과를 덮어쓴다
    const write = app.vault.adapter.write;
    let delayed = false;
    let release: () => void = () => undefined;
    vi.spyOn(app.vault.adapter, 'write').mockImplementation(async (path, data) => {
      if (path.endsWith('_converted.md')) {
        if (!delayed) {
          delayed = true;
          await new Promise<void>((r) => {
            release = r;
            setTimeout(r, 600);
          });
        } else release();
      }
      return write(path, data);
    });
    modifyAndSettle(DOC, `${TEXT}\n\n자동`);
    await vi.waitFor(() => expect(delayed).toBe(true), { interval: 5 });
    // 자동 변환이 끝나기 전에 다시 고치고 명령을 실행한다
    app.files.set(DOC, `${TEXT}\n\n명령`);
    run('convert-document-markdown');
    await idle();
    expect(Notice.shown).toHaveLength(2);
    expect(text('노트/내 문서_converted.md')).toContain('명령');
  });

  it('변환본 자신이 바뀐 것은 원문이 아니다', async () => {
    run('convert-document-markdown');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    const writes = vi.spyOn(app.vault.adapter, 'write');
    // 변환본의 변환본이 있어도 다시 만들지 않는다
    app.files.set('노트/내 문서_converted_converted.md', '');
    modifyAndSettle('노트/내 문서_converted.md', '고침');
    await idle();
    expect(conversions.md).toBe(1);
    expect(writes).not.toHaveBeenCalled();
  });
});

describe('블록 처리기', () => {
  const draw = async (source: string, lineStart: number | undefined) => {
    const el = document.createElement('div');
    const ctx = {
      sourcePath: DOC,
      getSectionInfo: () => (lineStart === undefined ? null : { lineStart }),
      addChild: () => undefined,
    };
    const { processors } = plugin as unknown as {
      processors: Map<string, (source: string, el: HTMLElement, ctx: unknown) => Promise<void>>;
    };
    await processors.get('mdv')!(source, el, ctx);
    return el;
  };
  const ids = (el: HTMLElement): (string | undefined)[] =>
    [...el.querySelectorAll<HTMLElement>('.mdv-block')].map((b) => b.dataset.mdvId);

  it('블록 자리에 그 블록과 문서의 설정 블록을 함께 놓는다. 원문은 코드 블록으로 먼저 보인다', async () => {
    const el = await draw('box 나 -> box 다\n', 11);
    expect(ids(el)).toEqual(['b6', 'b11']);
    const own = el.querySelector<HTMLElement>('.mdv-block[data-own]')!;
    // 블록 내용의 첫 줄 (1부터)
    expect(own.dataset.mdvLine).toBe('13');
    expect(own.querySelector('.mdv-source pre code')!.textContent).toBe('box 나 -> box 다\n');
    // 함께 놓은 설정 블록은 보이지 않는다
    expect(el.querySelectorAll<HTMLElement>('.mdv-block')[0]!.style.visibility).toBe('hidden');
  });

  it('원문에서 짝을 찾지 못한 블록은 줄 번호 id 와 겹치지 않는 id 를 받는다', async () => {
    const el = await draw('box 원문에 없음\n', 40);
    expect(ids(el)[0]).toBe(UNMATCHED_ID);
    expect(ids(el)).not.toContain('b11');
  });
});

describe('이미지를 자료로 바꿔 변환본에 넣기', () => {
  it('주소처럼 적은 이미지도 검사와 같은 이름으로 찾는다 (#74)', async () => {
    const png = Uint8Array.from(atob(DOT_PNG_BASE64), (c) => c.charCodeAt(0)).buffer;
    for (const name of ['점 하나.png', 'dot.png', '100%.png', 'a&b.png']) app.files.set(`노트/${name}`, png);
    const written = ['./점%20하나.png', './dot.png?v=1', './100%.png?v=1', './a&b.png', './없음.png'];
    app.open(DOC, `${written.map((w) => `![](${w})`).join('\n\n')}\n`);
    run('convert-document');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    const page = text('노트/내 문서_converted.html')!;
    expect(page.match(/<img src="data:image\/png;base64,/g)).toHaveLength(4);
    expect(page).toContain('src="./%EC%97%86%EC%9D%8C.png"');
  });

  it('이름에 %20 이나 &amp; 가 글자 그대로 든 파일도 image 줄에 적은 대로 찾는다 (#74)', async () => {
    const png = Uint8Array.from(atob(DOT_PNG_BASE64), (c) => c.charCodeAt(0)).buffer;
    for (const name of ['점%20둘.png', 'a&amp;c.png']) app.files.set(`노트/${name}`, png);
    app.open(DOC, `${F}mdv\ncols\n  image ./점%20둘.png\n  image ./a&amp;c.png\n${F}\n`);
    run('convert-document');
    await vi.waitFor(() => expect(Notice.shown).toHaveLength(1), WAIT);
    expect(Notice.shown[0]).not.toContain('경고');
    expect(text('노트/내 문서_converted.html')!.match(/<img src="data:image\/png;base64,/g)).toHaveLength(2);
  });
});

describe('Obsidian 문법 안내', () => {
  it('현재 단어를 예제와 함께 보여 주고 선택한 부분만 바꾼다', () => {
    const { suggest } = plugin as unknown as { suggest: import('../src/completion').MdvSuggest };
    const editor = {
      getLine: () => 'box 제목 {align: ce}',
      getValue: () => [F + 'mdv', editor.getLine(), F].join('\n'),
      replaceRange: vi.fn(),
      setCursor: vi.fn(),
    };
    const range = suggest.onTrigger({ line: 1, ch: 17 }, editor as never);
    expect(range?.query).toBe('ce');
    const item = suggest.getSuggestions()[0]!;
    const el = document.createElement('div');
    suggest.renderSuggestion(item, el);
    expect(el.textContent).toContain('align: center');
    suggest.context = { ...range!, editor: editor as never, file: app.workspace.getActiveFile() as never };
    suggest.selectSuggestion(item);
    expect(editor.replaceRange).toHaveBeenCalledWith('center', { line: 1, ch: 15 }, { line: 1, ch: 17 });
    expect(editor.setCursor).toHaveBeenCalledWith({ line: 1, ch: 21 });
    expect(
      suggest.onTrigger({ line: 0, ch: 2 }, { getLine: () => 'bo', getValue: () => 'bo' } as never),
    ).toBeNull();
  });

  it.each(['.완룔2', '.완료22'])('한글 스타일 %s에서 후보를 선택해야만 단어 전체가 바뀐다', (word) => {
    const { suggest } = plugin as unknown as { suggest: import('../src/completion').MdvSuggest };
    const editor = {
      getLine: () => 'box ' + word + ' 설계',
      getValue: () => [F + 'mdv', 'style 완료2 {fill:red}', editor.getLine(), F].join('\n'),
      replaceRange: vi.fn(),
      setCursor: vi.fn(),
    };
    const range = suggest.onTrigger({ line: 2, ch: 8 }, editor as never);
    expect(range?.query).toBe(word.slice(0, 4));
    expect(editor.replaceRange).not.toHaveBeenCalled();
    suggest.context = { ...range!, editor: editor as never, file: app.workspace.getActiveFile() as never };
    suggest.selectSuggestion(suggest.getSuggestions()[0]!);
    expect(editor.replaceRange).toHaveBeenCalledWith(
      '.완료2',
      { line: 2, ch: 4 },
      { line: 2, ch: 4 + word.length },
    );
    expect(editor.setCursor).toHaveBeenCalledWith({ line: 2, ch: 8 });
  });
});
