import { MarkdownView, Platform, setIcon, type Plugin } from 'obsidian';
import { findBlocks } from '@mdv/markdown';
import type { BlockResult, SourceBlock } from '@mdv/engine';

// 처음 비교한 시안의 번호를 유지한다. 채택한 다섯 방식에 3번은 없다.
const MODES = {
  hidden: '0 Hidden',
  hover: '1 Hover',
  config: '2 Config',
  label: '4 Label',
  compact: '5 Compact',
};
type Mode = keyof typeof MODES;
const STORAGE_KEY = 'mdv:hidden-blocks';
const isMode = (value: unknown): value is Mode => typeof value === 'string' && Object.hasOwn(MODES, value);

// 편집기 테마의 단추 스타일이 줄 높이를 바꾸지 않도록 그림과 마찬가지로 격리한다.
const CSS = `
  :host { display: block; }
  button {
    display: flex; align-items: center; gap: 6px; cursor: pointer;
    width: 100%; height: 18px; box-sizing: border-box;
    padding: 0 3px; border: 0; border-radius: 4px;
    background: transparent; color: var(--text-muted);
    font: 12px/1.2 var(--font-monospace); text-align: left;
  }
  svg { width: 13px; height: 13px; flex: none; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .label:after { content: ""; height: 1px; flex: 1; background: var(--background-modifier-border); margin-left: 5px; }
  .compact { height: 26px; padding: 0 9px; background: var(--background-secondary); border: 1px solid var(--background-modifier-border); }
  small { margin-left: auto; }
  .hover { height: 9px; opacity: 0; }
  .hover:is(:hover, :focus-visible) { opacity: 1; position: relative; z-index: 1; }
  button:is(:hover, :focus-visible) { color: var(--text-accent); background: var(--background-modifier-hover); }
  @media (hover: none) { .hover { height: 18px; opacity: 1; } }
  @media print { :host { display: none; } }
`;

/** 보관소 안의 Live Preview만 함께 전환한다. 문서와 렌더링 입력은 바꾸지 않는다. */
export class HiddenBlocks {
  private mode: Mode = 'config';
  private updates = new Set<() => void>();

  constructor(private plugin: Plugin) {
    // 이 API가 없는 이전 판에서는 플러그인을 켜 둔 동안만 선택을 유지한다.
    try {
      const saved: unknown = plugin.app.loadLocalStorage?.(STORAGE_KEY);
      if (isMode(saved)) this.mode = saved;
    } catch (error) {
      console.warn('[mdv] 숨긴 블록 표시 방식을 읽지 못했다', error);
    }
    let picker: HTMLSelectElement | undefined;
    const choose = (mode: Mode) => {
      this.mode = mode;
      if (picker) picker.value = mode;
      for (const update of this.updates) update();
      try {
        plugin.app.saveLocalStorage?.(STORAGE_KEY, mode);
      } catch (error) {
        console.warn('[mdv] 숨긴 블록 표시 방식을 저장하지 못했다', error);
      }
    };
    if (!Platform.isMobile) {
      const bar = plugin.addStatusBarItem();
      bar.createEl('span', { text: 'MDV' });
      picker = bar.createEl('select');
      picker.setAttribute('aria-label', '숨긴 MDV 블록 표시 방식');
      picker.style.cssText = 'margin-left: 6px; height: 24px; font-size: 12px; padding-block: 0;';
      picker.onchange = () => {
        if (picker && isMode(picker.value)) choose(picker.value);
      };
    }
    for (const mode of Object.keys(MODES) as Mode[]) {
      const option = picker?.createEl('option', { text: MODES[mode] });
      if (option) option.value = mode;
      plugin.addCommand({
        id: 'hidden-blocks-' + mode,
        name: '숨긴 블록 표시 · ' + MODES[mode],
        callback: () => choose(mode),
      });
    }
    if (picker) picker.value = this.mode;
  }

  /** 같은 노트를 두 번 열어도 표시가 속한 편집기로만 이동한다. */
  private editorOf(el: HTMLElement, path: string) {
    for (const { view } of this.plugin.app.workspace.getLeavesOfType('markdown')) {
      if (
        view instanceof MarkdownView &&
        view.file?.path === path &&
        view.getMode() === 'source' &&
        view.containerEl.contains(el)
      )
        return view.editor;
    }
    return undefined;
  }

  /** 실제로 숨긴 블록의 화면 수명에 맞춰 구독하고, 줄만 옮겨져도 위치를 갱신한다. */
  attach(
    root: HTMLElement,
    declaration: NonNullable<BlockResult['hiddenDeclaration']>,
    location: { readonly own: SourceBlock; line(): number | undefined },
    path: () => string,
  ) {
    if (!this.editorOf(root, path())) return;
    const drawn = location.own.source;
    const doc = root.ownerDocument;
    const config = declaration.role === 'config';
    const name = config ? 'config' : declaration.name;
    const full = config ? name : 'define ' + name;
    const host = doc.createElement('div');
    host.className = 'mdv-hidden-label';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    const button = doc.createElement('button');
    button.type = 'button';
    const icon = doc.createElement('span');
    icon.style.display = 'flex';
    setIcon(icon, config ? 'settings' : 'diamond');
    const label = doc.createElement('span');
    label.className = 'name';
    const line = doc.createElement('small');
    button.append(icon, label);
    shadow.append(style, button);
    button.onmousedown = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    button.onclick = (event) => {
      event.stopPropagation();
      if (location.own.source !== drawn) return;
      const editor = this.editorOf(root, path());
      if (!editor) return;
      // 갱신 대기 중에는 그릴 때의 줄 번호가 이미 다른 블록을 가리킬 수 있다.
      const open = location.line();
      const matches = findBlocks(editor.getValue()).filter((b) => b.source === drawn);
      const target = matches.length === 1 ? matches[0] : matches.find((b) => b.open === open);
      if (!target) return;
      const pos = { line: target.startLine - 1 + declaration.offset, ch: 0 };
      editor.focus();
      editor.setCursor(pos);
      editor.scrollIntoView({ from: pos, to: pos }, true);
    };

    const update = () => {
      if (this.mode === 'hidden' || (this.mode === 'config' && !config)) {
        host.remove();
        return;
      }
      const look = this.mode === 'config' ? 'label' : this.mode;
      const number = location.own.startLine + declaration.offset;
      if (button.className !== look) {
        button.className = look;
        label.textContent = look === 'label' ? name : full;
        if (look === 'compact') button.append(line);
        else line.remove();
      }
      const title = full + ' · ' + number + '행';
      if (button.title !== title) {
        button.title = title;
        button.setAttribute('aria-label', title + ' 편집');
        line.textContent = 'L' + number;
      }
      if (!host.parentNode) root.append(host);
    };
    this.updates.add(update);
    update();
    return {
      update,
      /** 자리는 두고 가린다. 떼어 내면 표시의 높이만큼 아래 글이 튄다. 가린 단추는 누르거나 키보드로 고를 수 없다 */
      veil: () => {
        host.style.visibility = 'hidden';
      },
      dispose: () => {
        this.updates.delete(update);
        button.onclick = null;
        host.remove();
      },
    };
  }
}
