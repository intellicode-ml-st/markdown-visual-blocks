/**
 * 검사용 가짜 obsidian 모듈. 플러그인이 쓰는 만큼만 흉내 낸다 (vitest.config.mjs 의 test.alias 로 이어진다).
 * 보관함(vault)은 메모리에 두고, 띄운 안내는 Notice.shown 에 모은다. 검사마다 fakeApp() 으로 새로 만든다
 */

export class TFile {
  readonly basename: string;
  readonly extension: string;
  constructor(readonly path: string) {
    const name = path.split('/').pop() ?? path;
    const dot = name.lastIndexOf('.');
    this.basename = dot > 0 ? name.slice(0, dot) : name;
    this.extension = dot > 0 ? name.slice(dot + 1) : '';
  }
}

export class Notice {
  static shown: string[] = [];
  constructor(message: string) {
    Notice.shown.push(message);
  }
}

export const normalizePath = (path: string): string =>
  path
    .split('/')
    .filter((p) => p !== '' && p !== '.')
    .join('/');

export const Platform = { isMobile: false };

export function setIcon(el: HTMLElement, name: string): void {
  el.dataset.icon = name;
}

export class MarkdownView {
  readonly containerEl = document.createElement('div');
  constructor(
    readonly file: TFile,
    readonly editor: { getValue(): string },
  ) {}
  getMode() {
    return 'source';
  }
}

/** 그린 것의 수명. 플러그인은 닫을 때 할 일을 register 로 맡긴다 */
class Component {
  private children = new Set<Component>();
  private cleanups: (() => unknown)[] = [];
  addChild<T extends Component>(child: T): T {
    this.children.add(child);
    return child;
  }
  removeChild(child: Component): void {
    if (this.children.delete(child)) child.unload();
  }
  register(cleanup: () => unknown): void {
    this.cleanups.push(cleanup);
  }
  unload(): void {
    for (const child of this.children) this.removeChild(child);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

export class MarkdownRenderChild extends Component {
  constructor(readonly containerEl: HTMLElement) {
    super();
  }
}

/** 칸 안의 Markdown 을 Obsidian 이 그리는 자리. 가짜는 글자를 문단 하나로 넣는다 */
export const MarkdownRenderer = {
  render: async (_app: unknown, markdown: string, el: HTMLElement, path: string): Promise<void> => {
    const p = el.ownerDocument.createElement('p');
    p.dataset.sourcePath = path;
    p.textContent = markdown;
    el.appendChild(p);
  },
};

interface Command {
  id: string;
  name: string;
  callback?: () => void;
  checkCallback?: (checking: boolean) => boolean | void;
  editorCheckCallback?: (checking: boolean, editor: FakeEditor, info: EditorInfo) => boolean | void;
}
interface FakeEditor {
  getValue(): string;
  getCursor(): { line: number; ch: number };
}
interface EditorInfo {
  editor: FakeEditor;
  file: TFile | null;
}
type CodeBlockProcessor = (source: string, el: HTMLElement, ctx: unknown) => unknown;

export class EditorSuggest {}

export class Plugin extends Component {
  suggest?: EditorSuggest;
  registerEditorSuggest(suggest: EditorSuggest): void {
    this.suggest = suggest;
  }
  readonly editorExtensions: unknown[] = [];
  registerEditorExtension(extension: unknown): void {
    this.editorExtensions.push(extension);
  }
  readonly commands: Command[] = [];
  readonly processors = new Map<string, CodeBlockProcessor>();
  constructor(
    readonly app: FakeApp,
    readonly manifest: unknown = {},
  ) {
    super();
  }
  onload(): void {}
  addStatusBarItem(): HTMLElement {
    const bar = document.createElement('div');
    document.body.appendChild(bar);
    this.register(() => bar.remove());
    return bar;
  }
  addCommand(command: Command): Command {
    this.commands.push(command);
    return command;
  }
  registerEvent(off: () => void): void {
    this.register(off);
  }
  registerMarkdownCodeBlockProcessor(language: string, processor: CodeBlockProcessor): void {
    this.processors.set(language, processor);
  }
  /** 검사용: 명령 팔레트에서 실행하듯 부른다. 실행할 수 없는 상태면 false */
  runCommand(id: string): boolean {
    const command = this.commands.find((c) => c.id === id);
    if (command?.editorCheckCallback) {
      // Obsidian 은 편집 중인 편집기가 있을 때만 부른다. 읽기 화면에는 없다
      const info = this.app.workspace.activeEditor;
      if (!info || !command.editorCheckCallback(true, info.editor, info)) return false;
      command.editorCheckCallback(false, info.editor, info);
      return true;
    }
    if (command?.callback) {
      command.callback();
      return true;
    }
    if (!command?.checkCallback || command.checkCallback(true) === false) return false;
    command.checkCallback(false);
    return true;
  }
}

export type FakeApp = ReturnType<typeof fakeApp>;

/** 메모리 보관함과 작업 공간. modify 는 파일을 바꾸고 바뀜 알림을 보낸다 */
export function fakeApp() {
  const files = new Map<string, string | ArrayBuffer>();
  type Listener = (file: TFile, oldPath?: string) => unknown;
  const listeners = new Map<string, Set<Listener>>();
  type EditorChange = (editor: { getValue(): string }, info: { file: TFile | null }) => unknown;
  const editors = new Set<EditorChange>();
  const buffers = new Map<string, MarkdownView>();
  let active: TFile | null = null;
  const missing = (path: string): Error => new Error(`파일 없음: ${path}`);

  const storage = new Map<string, unknown>();
  const app = {
    files,
    loadLocalStorage: (key: string) => storage.get(key),
    saveLocalStorage: (key: string, value: unknown) => storage.set(key, value),
    vault: {
      adapter: {
        exists: async (path: string) => files.has(path),
        read: async (path: string) => {
          const value = files.get(path);
          if (typeof value !== 'string') throw missing(path);
          return value;
        },
        readBinary: async (path: string) => {
          const value = files.get(path);
          if (!(value instanceof ArrayBuffer)) throw missing(path);
          return value;
        },
        write: async (path: string, text: string) => {
          files.set(path, text);
        },
        writeBinary: async (path: string, data: ArrayBuffer) => {
          files.set(path, data.slice(0));
        },
      },
      getAbstractFileByPath: (path: string) => (files.has(path) ? new TFile(path) : null),
      cachedRead: async (file: TFile) => {
        const value = files.get(file.path);
        if (typeof value !== 'string') throw missing(file.path);
        return value;
      },
      on: (name: string, listener: Listener) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(listener);
        return () => listeners.get(name)!.delete(listener);
      },
    },
    workspace: {
      on: (_name: 'editor-change', listener: EditorChange) => {
        editors.add(listener);
        return () => editors.delete(listener);
      },
      getActiveFile: () => active,
      activeEditor: null as EditorInfo | null,
      getActiveViewOfType: () => null,
      getLeavesOfType: () => [...buffers.values()].map((view) => ({ view })),
    },
    /** 검사용: 문서를 보관함에 두고 편집기에서 연다 */
    open(path: string, text: string): TFile {
      files.set(path, text);
      active = new TFile(path);
      return active;
    },
    /** 검사용: 편집기에 커서를 둔다. 줄은 0부터. text 는 아직 저장하지 않은 글, path 가 null 이면 파일이 없는 편집기 */
    cursor(path: string | null, text: string, line: number): void {
      app.workspace.activeEditor = {
        editor: { getValue: () => text, getCursor: () => ({ line, ch: 0 }) },
        file: path === null ? null : new TFile(path),
      };
    },
    /** 검사용: 문서를 고친다 (바뀜 알림을 보낸다) */
    modify(path: string, text: string): void {
      files.set(path, text);
      const file = new TFile(path);
      for (const listener of listeners.get('modify') ?? []) listener(file);
    },
    edit(path: string | null, text: string): void {
      const editor = { getValue: () => text };
      const file = path ? new TFile(path) : null;
      if (file) buffers.set(file.path, new MarkdownView(file, editor));
      for (const listener of editors) listener(editor, { file });
    },
    closeEditor(path: string): void {
      buffers.delete(path);
    },
    rename(from: string, to: string): void {
      files.set(to, files.get(from)!);
      files.delete(from);
      const view = buffers.get(from);
      if (view) buffers.set(to, new MarkdownView(new TFile(to), view.editor));
      buffers.delete(from);
      for (const listener of listeners.get('rename') ?? []) listener(new TFile(to), from);
    },
  };
  return app;
}

/** Obsidian 이 HTMLElement 에 붙여 주는 도우미. 플러그인의 블록 처리기가 쓴다 */
type ElementInfo = { cls?: string; text?: string };
if (typeof HTMLElement !== 'undefined' && !('createDiv' in HTMLElement.prototype)) {
  Object.assign(HTMLElement.prototype, {
    createEl(this: HTMLElement, tag: string, info: ElementInfo = {}) {
      const el = this.ownerDocument.createElement(tag);
      if (info.cls) el.className = info.cls;
      if (info.text !== undefined) el.textContent = info.text;
      this.appendChild(el);
      return el;
    },
    createDiv(
      this: HTMLElement & { createEl(tag: string, info?: ElementInfo): HTMLElement },
      info?: ElementInfo,
    ) {
      return this.createEl('div', info);
    },
  });
}
