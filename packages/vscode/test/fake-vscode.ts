/**
 * 검사용 가짜 vscode 모듈. 어댑터가 쓰는 만큼만 흉내 낸다 (vitest.config.mjs 의 test.alias 로 이어진다).
 * 호스트의 상태(파일, 안내, 명령, 결과 창)는 host 로 들여다보고, 검사마다 host.reset() 으로 비운다.
 * 결과 창의 화면 쪽은 흉내 내지 않는다. host.panelSide 에 무엇이 답할지 검사가 정한다
 */
import type { FromPanel, ToPanel } from '@mdv/web';

type Listener<T> = (value: T) => unknown;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  const event = (listener: Listener<T>) => {
    listeners.add(listener);
    return { dispose: () => listeners.delete(listener) };
  };
  const fire = (value: T): unknown[] => [...listeners].map((l) => l(value));
  return { event, fire, clear: () => listeners.clear() };
}

const normalize = (path: string): string => {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part !== '.' && part !== '') out.push(part);
  }
  return `/${out.join('/')}`;
};

export class Uri {
  private constructor(
    readonly scheme: string,
    readonly path: string,
  ) {}
  static file(path: string): Uri {
    return new Uri('file', normalize(path));
  }
  static joinPath(base: Uri, ...parts: string[]): Uri {
    return new Uri(base.scheme, normalize([base.path, ...parts].join('/')));
  }
  with(change: { path?: string }): Uri {
    return new Uri(this.scheme, change.path ?? this.path);
  }
  get fsPath(): string {
    return this.path;
  }
  toString(): string {
    return `${this.scheme}://${this.path}`;
  }
}

export const ViewColumn = { One: 1, Two: 2, Beside: -2 } as const;
export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 } as const;

export const CodeActionKind = { QuickFix: 'quickfix' } as const;

export class Position {
  constructor(
    readonly line: number,
    readonly character: number,
  ) {}
}
export class Range {
  readonly start: Position;
  readonly end: Position;
  constructor(startLine: number, startCharacter: number, endLine: number, endCharacter: number) {
    this.start = new Position(startLine, startCharacter);
    this.end = new Position(endLine, endCharacter);
  }
}
export class WorkspaceEdit {
  readonly edits: { uri: Uri; range: Range; text: string }[] = [];
  replace(uri: Uri, range: Range, text: string): void {
    this.edits.push({ uri, range, text });
  }
}
export class CodeAction {
  edit?: WorkspaceEdit;
  diagnostics?: Diagnostic[];
  isPreferred?: boolean;
  constructor(
    readonly title: string,
    readonly kind: string,
  ) {}
}

export class Diagnostic {
  source?: string;
  code?: unknown;
  constructor(
    readonly range: Range,
    readonly message: string,
    readonly severity: number,
  ) {}
}

/** 편집기의 문서. 검사가 내용을 바꾸고(setText) 닫을(close) 수 있다 */
export interface FakeDocument {
  uri: Uri;
  languageId: string;
  isClosed: boolean;
  readonly lineCount: number;
  getText(): string;
  lineAt(line: number): { range: Range };
  setText(text: string): void;
}

export interface FakePanel {
  title: string;
  options: unknown;
  /** 확장이 결과 창에 보낸 메시지 */
  posted: ToPanel[];
  disposed: boolean;
}

const saved = emitter<FakeDocument>();
const opened = emitter<FakeDocument>();
const changed = emitter<{ document: FakeDocument }>();
const closed = emitter<FakeDocument>();

export const host = {
  /** 파일 경로 → 내용 */
  files: new Map<string, Uint8Array>(),
  /** 사용자에게 보인 안내. status 는 상태 표시줄 */
  messages: [] as { level: 'info' | 'warning' | 'error' | 'status'; text: string }[],
  commands: new Map<string, (...args: unknown[]) => unknown>(),
  panels: [] as FakePanel[],
  documents: [] as FakeDocument[],
  completions: undefined as
    | {
        provideCompletionItems(
          document: FakeDocument,
          position: { line: number; character: number },
        ): CompletionItem[] | undefined;
      }
    | undefined,
  diagnostics: new Map<string, Diagnostic[]>(),
  codeActions: undefined as
    | {
        provideCodeActions(
          document: FakeDocument,
          range: Range,
          context: { diagnostics: readonly Diagnostic[] },
        ): CodeAction[];
      }
    | undefined,
  activeTextEditor: undefined as
    { document: FakeDocument; selection: { active: { line: number; character: number } } } | undefined,
  /**
   * 결과 창의 화면 쪽. 확장이 보낸 메시지를 받아 reply 로 답한다. 정하지 않으면 아무 답도 하지 않는다.
   * 결과 창이 뜨면 화면 쪽이 먼저 ready 를 보내는 것은 가짜가 한다
   */
  panelSide: undefined as ((message: ToPanel, reply: (message: FromPanel) => void) => void) | undefined,

  text(path: string): string | undefined {
    const bytes = this.files.get(path);
    return bytes && new TextDecoder().decode(bytes);
  },
  document(path: string, text: string, languageId = 'markdown'): FakeDocument {
    let content = text;
    const doc: FakeDocument = {
      uri: Uri.file(path),
      languageId,
      isClosed: false,
      get lineCount() {
        return content.split('\n').length;
      },
      getText: () => content,
      lineAt: (line) => ({ range: new Range(line, 0, line, content.split('\n')[line]!.length) }),
      setText: (next) => {
        content = next;
      },
    };
    this.documents.push(doc);
    return doc;
  },
  /** 편집기에서 연다 (열림 알림을 보낸다) */
  open(doc: FakeDocument, active = { line: 0, character: 0 }): void {
    this.activeTextEditor = { document: doc, selection: { active } };
    opened.fire(doc);
  },
  /** 내용을 바꾼다 (바뀜 알림을 보낸다) */
  change(doc: FakeDocument, text: string): void {
    doc.setText(text);
    changed.fire({ document: doc });
  },
  /** 저장한다. 저장 알림에 걸린 일이 끝날 때까지 기다릴 수 있게 돌려준다 */
  save(doc: FakeDocument): Promise<unknown[]> {
    this.files.set(doc.uri.path, new TextEncoder().encode(doc.getText()));
    return Promise.all(saved.fire(doc));
  },
  close(doc: FakeDocument): void {
    doc.isClosed = true;
    closed.fire(doc);
  },
  reset(): void {
    this.files.clear();
    this.messages = [];
    this.commands.clear();
    this.panels = [];
    this.documents = [];
    this.completions = undefined;
    this.codeActions = undefined;
    this.diagnostics.clear();
    this.activeTextEditor = undefined;
    this.panelSide = undefined;
    for (const e of [saved, opened, changed, closed]) e.clear();
  },
};

const notFound = (uri: Uri): Error =>
  Object.assign(new Error(`파일 없음: ${uri.path}`), { code: 'FileNotFound' });

export const workspace = {
  fs: {
    readFile: async (uri: Uri): Promise<Uint8Array> => {
      const bytes = host.files.get(uri.path);
      if (!bytes) throw notFound(uri);
      return bytes;
    },
    writeFile: async (uri: Uri, bytes: Uint8Array): Promise<void> => {
      host.files.set(uri.path, new Uint8Array(bytes));
    },
    stat: async (uri: Uri): Promise<{ size: number }> => {
      const bytes = host.files.get(uri.path);
      if (!bytes) throw notFound(uri);
      return { size: bytes.length };
    },
  },
  get textDocuments(): FakeDocument[] {
    return host.documents.filter((d) => !d.isClosed);
  },
  onDidSaveTextDocument: saved.event,
  onDidOpenTextDocument: opened.event,
  onDidChangeTextDocument: changed.event,
  onDidCloseTextDocument: closed.event,
};

const say =
  (level: 'info' | 'warning' | 'error') =>
  async (text: string): Promise<undefined> => {
    host.messages.push({ level, text });
    return undefined;
  };

export const window = {
  get activeTextEditor() {
    return host.activeTextEditor;
  },
  showInformationMessage: say('info'),
  showWarningMessage: say('warning'),
  showErrorMessage: say('error'),
  setStatusBarMessage: (text: string) => {
    host.messages.push({ level: 'status', text });
    return { dispose: () => undefined };
  },
  createWebviewPanel: (_viewType: string, title: string, _column: unknown, options: unknown) => {
    const record: FakePanel = { title, options, posted: [], disposed: false };
    host.panels.push(record);
    const received = emitter<FromPanel>();
    const disposed = emitter<void>();
    const reply = (message: FromPanel): void => {
      if (!record.disposed) received.fire(message);
    };
    const panel = {
      webview: {
        html: '',
        cspSource: 'vscode-resource:',
        asWebviewUri: (uri: Uri) => uri,
        onDidReceiveMessage: received.event,
        postMessage: async (message: ToPanel): Promise<boolean> => {
          record.posted.push(message);
          // 화면 쪽은 따로 돈다. 확장 쪽의 다음 줄이 먼저 실행되게 한 박자 늦춘다
          setTimeout(() => host.panelSide?.(message, reply), 0);
          return true;
        },
      },
      onDidDispose: disposed.event,
      dispose: () => {
        if (record.disposed) return;
        record.disposed = true;
        disposed.fire();
      },
    };
    // 결과 창의 스크립트가 뜨면 먼저 ready 를 보낸다
    setTimeout(() => reply({ type: 'ready' }), 0);
    return panel;
  },
};

export const commands = {
  registerCommand: (id: string, run: (...args: unknown[]) => unknown) => {
    host.commands.set(id, run);
    return { dispose: () => host.commands.delete(id) };
  },
  executeCommand: async (id: string, ...args: unknown[]): Promise<unknown> => {
    const run = host.commands.get(id);
    if (!run) throw new Error(`명령 없음: ${id}`);
    return run(...args);
  },
};

export const CompletionItemKind = { Keyword: 13, Property: 9, Value: 12 };
export class CompletionItem {
  constructor(
    readonly label: string,
    readonly kind: number,
  ) {}
}

export const languages = {
  registerCodeActionsProvider: (_selector: string[], provider: typeof host.codeActions) => {
    host.codeActions = provider;
    return {
      dispose: () => {
        host.codeActions = undefined;
      },
    };
  },
  registerCompletionItemProvider: (_selector: string[], provider: typeof host.completions) => {
    host.completions = provider;
    return {
      dispose: () => {
        host.completions = undefined;
      },
    };
  },
  createDiagnosticCollection: () => ({
    set: (uri: Uri, list: Diagnostic[]) => host.diagnostics.set(uri.path, list),
    delete: (uri: Uri) => host.diagnostics.delete(uri.path),
    dispose: () => host.diagnostics.clear(),
  }),
};

/** 확장의 문맥. 어댑터는 extensionUri 와 subscriptions 만 쓴다 */
export function fakeContext() {
  return { extensionUri: Uri.file('/ext'), subscriptions: [] as { dispose(): unknown }[] };
}
