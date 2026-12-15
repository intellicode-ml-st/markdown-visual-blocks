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

export class MarkdownView {}

/** 그린 것의 수명. 플러그인은 닫을 때 할 일을 register 로 맡긴다 */
export class MarkdownRenderChild {
  readonly cleanups: (() => unknown)[] = [];
  constructor(readonly containerEl: HTMLElement) {}
  register(cleanup: () => unknown): void {
    this.cleanups.push(cleanup);
  }
}

/** 칸 안의 Markdown 을 Obsidian 이 그리는 자리. 가짜는 글자를 문단 하나로 넣는다 */
export const MarkdownRenderer = {
  render: async (_app: unknown, markdown: string, el: HTMLElement): Promise<void> => {
    const p = el.ownerDocument.createElement('p');
    p.textContent = markdown;
    el.appendChild(p);
  },
};

interface Command {
  id: string;
  name: string;
  checkCallback?: (checking: boolean) => boolean | void;
}
type CodeBlockProcessor = (source: string, el: HTMLElement, ctx: unknown) => unknown;

export class EditorSuggest {}

export class Plugin {
  suggest?: EditorSuggest;
  registerEditorSuggest(suggest: EditorSuggest): void {
    this.suggest = suggest;
  }
  readonly commands: Command[] = [];
  readonly processors = new Map<string, CodeBlockProcessor>();
  constructor(
    readonly app: FakeApp,
    readonly manifest: unknown = {},
  ) {}
  onload(): void {}
  addCommand(command: Command): Command {
    this.commands.push(command);
    return command;
  }
  registerEvent(): void {}
  register(): void {}
  registerMarkdownCodeBlockProcessor(language: string, processor: CodeBlockProcessor): void {
    this.processors.set(language, processor);
  }
  /** 검사용: 명령 팔레트에서 실행하듯 부른다. 실행할 수 없는 상태면 false */
  runCommand(id: string): boolean {
    const command = this.commands.find((c) => c.id === id);
    if (!command?.checkCallback || command.checkCallback(true) === false) return false;
    command.checkCallback(false);
    return true;
  }
}

export type FakeApp = ReturnType<typeof fakeApp>;

/** 메모리 보관함과 작업 공간. modify 는 파일을 바꾸고 바뀜 알림을 보낸다 */
export function fakeApp() {
  const files = new Map<string, string | ArrayBuffer>();
  const modifyListeners: ((file: TFile) => unknown)[] = [];
  let active: TFile | null = null;
  const missing = (path: string): Error => new Error(`파일 없음: ${path}`);

  const app = {
    files,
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
      on: (name: string, listener: (file: TFile) => unknown) => {
        if (name === 'modify') modifyListeners.push(listener);
        return { name };
      },
    },
    workspace: {
      getActiveFile: () => active,
      getActiveViewOfType: () => null,
    },
    /** 검사용: 문서를 보관함에 두고 편집기에서 연다 */
    open(path: string, text: string): TFile {
      files.set(path, text);
      active = new TFile(path);
      return active;
    },
    /** 검사용: 문서를 고친다 (바뀜 알림을 보낸다) */
    modify(path: string, text: string): void {
      files.set(path, text);
      const file = new TFile(path);
      for (const listener of modifyListeners) listener(file);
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
