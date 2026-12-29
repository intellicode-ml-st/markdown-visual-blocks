// @vitest-environment happy-dom
import { forEachDiagnostic, forceLinting, linter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState, Transaction, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as markdown from '@mdv/markdown';
import MdvPlugin from '../src/main';
import { mdvLint } from '../src/lint';
import { fakeApp } from './fake-obsidian';

vi.mock('@mdv/markdown', async (original) => {
  const real = await original<typeof markdown>();
  return { ...real, diagnose: vi.fn(real.diagnose), fixText: vi.fn(real.fixText) };
});

const views: EditorView[] = [];
/** 글을 바꾼 편집마다, 무엇으로 한 편집인지. 실행 취소의 단위다 */
const edits: (string | undefined)[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const view of views.splice(0)) view.destroy();
  edits.length = 0;
  vi.mocked(markdown.diagnose).mockClear();
  vi.mocked(markdown.fixText).mockClear();
});

type Shown = Diagnostic & { text: string; line: number };

/** 문서를 실제 편집기로 연다 */
const open = (...lines: string[]): EditorView => openWith([mdvLint()], ...lines);

function openWith(lints: Extension[], ...lines: string[]): EditorView {
  const view = new EditorView({
    state: EditorState.create({
      doc: lines.join('\n'),
      extensions: [
        ...lints,
        EditorView.updateListener.of(({ transactions }) => {
          for (const tr of transactions) if (tr.docChanged) edits.push(tr.annotation(Transaction.userEvent));
        }),
      ],
    }),
    parent: document.body,
  });
  views.push(view);
  return view;
}

/** 기다리지 않고 진단하고, 지금 편집기에 있는 밑줄을 모은다 */
async function lint(view: EditorView): Promise<Shown[]> {
  await Promise.resolve(); // 진단기는 블록이 있는 것을 본 바로 뒤에 켜진다
  forceLinting(view);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return shown(view);
}

function shown(view: EditorView): Shown[] {
  const found: Shown[] = [];
  forEachDiagnostic(view.state, (d, from, to) =>
    found.push({
      ...d,
      from,
      to,
      text: view.state.sliceDoc(from, to),
      line: view.state.doc.lineAt(from).number,
    }),
  );
  return found;
}

const on = (found: Shown[], line: number): Shown | undefined => found.find((d) => d.line === line);
/** 1부터 세는 줄 번호의 글을 바꾼 사본 */
const swap = (lines: string[], changed: Record<number, string>): string[] =>
  lines.map((line, i) => changed[i + 1] ?? line);
const text = (view: EditorView): string[] => view.state.doc.toString().split('\n');
const names = (d: Diagnostic | undefined): string[] => (d?.actions ?? []).map((a) => a.name);
function press(view: EditorView, d: Shown | undefined, name: string): void {
  const action = d?.actions?.find((a) => a.name.startsWith(name));
  if (!action) throw new Error(`단추 없음: ${name} (${names(d).join()})`);
  action.apply(view, d!.from, d!.to);
}

const F = '```';

describe('Obsidian 편집 중 진단 표시', () => {
  it('플러그인이 편집기 확장으로 등록한다', () => {
    const plugin = new MdvPlugin(fakeApp() as never, {} as never);
    plugin.onload();
    expect((plugin as unknown as { editorExtensions: unknown[] }).editorExtensions).toHaveLength(1);
    plugin.unload();
  });

  it('틀린 줄의 글자에만 밑줄을 긋고, 고치면 지운다', async () => {
    const view = open('# 글', `${F}mdv`, 'rows', '  box #a 가', '  bax 나  ', F, 'bax 밖');
    const [first, ...rest] = await lint(view);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ line: 5, text: 'bax 나' });
    expect(first!.source).toMatch(/^MDV\d{4}$/);
    expect(first!.message).not.toBe('');

    const at = view.state.doc.toString().indexOf('bax');
    view.dispatch({ changes: { from: at, to: at + 3, insert: 'box' } });
    expect(await lint(view)).toEqual([]);
  });

  it('그림을 막는 오류와 경고를 나눈다', async () => {
    const doc = [`${F}mdv`, 'rows', '  box 가', '  bax 나', F, '', `${F}mdv`, '"""', F];
    const found = await lint(open(...doc));
    const expected = markdown.diagnose(doc.join('\n'));
    expect(new Set(expected.map((d) => d.fatal))).toEqual(new Set([true, false]));
    expect(found.map((d) => [d.line, d.severity])).toEqual(
      expected.map((d) => [d.line, d.fatal ? 'error' : 'warning']),
    );
  });

  it('인용문과 목록 안의 블록에서 앞머리를 빼고 긋는다', async () => {
    const quote = await lint(open(`> ${F}mdv`, '> rows', '>   bax 나', `> ${F}`));
    expect(quote.map((d) => [d.line, d.text])).toEqual([[3, 'bax 나']]);
    const list = await lint(open('- 글', '', `  ${F}mdv`, '  rows', '    bax 나', `  ${F}`));
    expect(list.map((d) => [d.line, d.text])).toEqual([[5, 'bax 나']]);
  });

  it('빈 줄에 난 진단과 문서 끝을 넘는 줄 번호에서 멈추지 않는다', async () => {
    const at = (line: number): markdown.Diagnosis => ({ line, ref: 'MDV1000', message: '가', fatal: false });
    vi.mocked(markdown.diagnose).mockReturnValueOnce([at(2), at(99)]);
    const found = await lint(open(`${F}mdv`, '', 'box 가', F));
    expect(found.map((d) => d.line)).toEqual([2, 4]);
  });

  it('전용 블록이 없는 노트는 진단하지 않는다', async () => {
    expect(await lint(open('# 글', '', `${F}js`, 'bax', F))).toEqual([]);
    expect(markdown.diagnose).not.toHaveBeenCalled();
  });

  it('전용 블록이 없는 노트에서는 다른 플러그인이 직접 넣은 표시를 지우지 않는다', async () => {
    const view = open('# mdv 이야기', '', `${F}mdvx`, 'bax', F);
    view.dispatch(setDiagnostics(view.state, [{ from: 0, to: 1, severity: 'info', message: '남의 표시' }]));
    view.dispatch({ changes: { from: view.state.doc.length, insert: ' 글' } });
    expect((await lint(view)).map((d) => d.message)).toEqual(['남의 표시']);
  });

  it('다른 코드 블록 안에 예시만 적은 노트에서도 지우지 않는다 (#77 리뷰)', async () => {
    const view = open('# 적는 법', '', `${F}${F}`, `${F}mdv`, 'bax', F, `${F}${F}`);
    view.dispatch(setDiagnostics(view.state, [{ from: 0, to: 1, severity: 'info', message: '남의 표시' }]));
    view.dispatch({ changes: { from: 0, insert: '글 ' } });
    expect((await lint(view)).map((d) => d.message)).toEqual(['남의 표시']);
  });

  it('편집하다가 전용 블록이 생기면 그때부터 진단하고, 없어지면 밑줄을 지운다', async () => {
    const view = open('# 글', '', 'rows', '  bax 나', '~~~');
    expect(await lint(view)).toEqual([]);
    const at = view.state.doc.line(2).from;
    view.dispatch({ changes: { from: at, insert: '~~~ mdv' } });
    expect((await lint(view)).map((d) => d.line)).toEqual([4]);
    view.dispatch({ changes: { from: at, to: at + 7 } });
    expect(await lint(view)).toEqual([]);
  });

  it('블록이 있는 것을 본 바로 뒤에 편집기를 닫아도 멈추지 않는다', async () => {
    const view = open(`${F}mdv`, 'bax 나', F);
    const dispatch = vi.spyOn(view, 'dispatch');
    view.destroy();
    await Promise.resolve();
    expect(dispatch).not.toHaveBeenCalled();
  });

  // 진단 모듈은 모든 플러그인의 설정을 하나로 합친다. Obsidian 1.12.7 까지의 모듈은 delay 가 서로 다르면
  // 예외를 던져 노트가 열리지 않는다. 지금 모듈은 큰 값을 고르므로, 우리가 값을 넘기면 5ms 가 지켜지지 않는다
  it.each(['먼저', '나중에'])(
    '기다리는 시간을 정한 다른 진단기보다 %s 켜져도 설정이 부딪치지 않는다',
    async (order) => {
      vi.useFakeTimers();
      const other = linter(() => [], { delay: 5 });
      const lints = order === '먼저' ? [mdvLint(), other] : [other, mdvLint()];
      const view = openWith(lints, `${F}mdv`, 'rows', '  bax 나', F);
      await vi.advanceTimersByTimeAsync(50);
      expect(shown(view).map((d) => d.line)).toEqual([3]);
    },
  );

  it('진단이 실패하면 지난 밑줄을 지우고 편집은 계속된다', async () => {
    const view = open(`${F}mdv`, 'rows', '  bax 나', F);
    expect(await lint(view)).toHaveLength(1);
    vi.mocked(markdown.diagnose).mockImplementationOnce(() => {
      throw new Error('진단 실패');
    });
    view.dispatch({ changes: { from: 0, insert: '\n' } });
    expect(await lint(view)).toEqual([]);
    view.dispatch({ changes: { from: 0, insert: '\n' } });
    expect((await lint(view)).map((d) => d.line)).toEqual([5]);
  });
});

describe('Obsidian 에서 옛 표기 고치기', () => {
  const OLD = [
    `${F}mdv`,
    'cols',
    '  box #a $이름',
    '  box #b $주소',
    'a -> b',
    '---',
    '이름: 김',
    '주소: 서울',
    F,
  ];

  it('그 줄만 한 번의 편집으로 고친다', async () => {
    const view = open(...OLD);
    const found = await lint(view);
    // 3번과 4번 줄은 값이 없다는 진단이다. 고칠 것은 그 줄에 없다
    expect(found.filter((d) => names(d).length > 0).map((d) => d.line)).toEqual([5, 7, 8]);
    expect(names(on(found, 5))).toEqual(['이 줄 고치기', '이 문서의 옛 표기 모두 고치기 (3줄)']);
    press(view, on(found, 5), '이 줄');
    expect(text(view)).toEqual(swap(OLD, { 5: '#a -> #b' }));
    // 입력(input.type)이나 이름 없는 편집은 바로 앞의 입력과 합쳐져 함께 되돌려진다
    expect(edits).toEqual(['mdv.fix']);
  });

  it('문서의 옛 표기를 한 번의 편집으로 모두 고친다', async () => {
    const view = open(...OLD);
    press(view, on(await lint(view), 7), '이 문서');
    expect(text(view)).toEqual(swap(OLD, { 5: '#a -> #b', 7: '$이름 = 김', 8: '$주소 = 서울' }));
    expect(edits).toEqual(['mdv.fix']);
    expect(await lint(view)).toEqual([]);
  });

  it('같은 이름을 아래에 또 적었으면 함께 고친다', async () => {
    const doc = [`${F}mdv`, 'box $이름', '---', '이름: 하나', '이름: 둘', F];
    const view = open(...doc);
    const found = await lint(view);
    expect(names(on(found, 4))[0]).toBe('이 줄 고치기 (같은 이름의 아래 1줄도 함께)');
    press(view, on(found, 4), '이 줄');
    expect(text(view)).toEqual(swap(doc, { 4: '$이름 = 하나', 5: '$이름 = 둘' }));
  });

  it('밑줄이 생긴 뒤 위에 줄을 넣어도 맞는 줄을 고친다', async () => {
    const view = open(...OLD);
    await lint(view);
    view.dispatch({ changes: { from: 0, insert: '# 글\n\n' } });
    press(view, on(shown(view), 9), '이 줄');
    expect(text(view)).toEqual(['# 글', '', ...swap(OLD, { 7: '$이름 = 김' })]);
  });

  it('그 사이에 줄을 손으로 고쳤으면 건드리지 않는다', async () => {
    const view = open(...OLD);
    await lint(view);
    const line = view.state.doc.line(5);
    view.dispatch({ changes: { from: line.from, to: line.to, insert: '#b -> #a' } });
    const now = text(view);
    const stale = on(shown(view), 5) ?? {
      ...on(await lint(open(...OLD)), 5)!,
      from: line.from,
      to: line.to,
    };
    press(view, stale, '이 줄');
    expect(text(view)).toEqual(now);
  });

  it('여러 줄 값의 본문과 옛 표기가 아닌 진단에는 단추가 없다', async () => {
    const view = open(
      `${F}mdv`,
      'rows',
      '  box $설명',
      '  bax 나',
      '---',
      '설명: """',
      '주소: 서울',
      '"""',
      F,
    );
    const found = await lint(view);
    const buttons = new Map(found.map((d) => [d.line, names(d)]));
    expect([...buttons.keys()]).toEqual(expect.arrayContaining([4, 6, 7]));
    expect(buttons.get(4)).toEqual([]);
    expect(buttons.get(6)).toEqual(['이 줄 고치기']);
    expect(buttons.get(7)).toEqual([]);
  });

  it('옛 표기가 없으면 고칠 줄을 찾지 않는다', async () => {
    expect(await lint(open(`${F}mdv`, 'rows', '  bax 나', F))).toHaveLength(1);
    expect(markdown.fixText).not.toHaveBeenCalled();
  });
});
