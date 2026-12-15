import { MarkdownRenderChild, MarkdownRenderer, type App, type MarkdownPostProcessorContext } from 'obsidian';
import { findSlots, formatWarning, type SourceBlock } from '@mdv/engine';
import { mountAll, resultOf } from '@mdv/web';

export const UNMATCHED_ID = 'unmatched';

/** 같은 원문이라도 분할 화면마다 수명과 그리는 시점이 다르다. */
export class BlockView {
  own: SourceBlock;
  visible = true;
  dirty = true;
  private child: MarkdownRenderChild;
  private pending?: MarkdownRenderChild;
  private shown?: MarkdownRenderChild;
  private resize: ResizeObserver;
  private intersection?: IntersectionObserver;
  private disposed = false;
  private newline: string;

  constructor(
    private app: App,
    source: string,
    private el: HTMLElement,
    private ctx: MarkdownPostProcessorContext,
    wake: () => void,
    private unregister: () => void,
  ) {
    this.newline = source.endsWith('\n') ? '\n' : '';
    this.own = { id: UNMATCHED_ID, source: source.replace(/\n$/, ''), startLine: 1 };
    this.child = new MarkdownRenderChild(el);
    this.resize = new ResizeObserver(() => this.mount());
    this.resize.observe(el);
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersection = new IntersectionObserver((entries) => {
        if (this.disposed) return;
        this.visible = entries[entries.length - 1]!.isIntersecting;
        if (this.visible) wake();
      });
      this.intersection.observe(el);
    }
    el.replaceChildren(this.fallback());
    this.child.register(() => this.cleanup());
    ctx.addChild(this.child);
  }

  line(): number | undefined {
    return this.ctx.getSectionInfo(this.el)?.lineStart;
  }

  private fallback(): HTMLElement {
    const pre = this.el.ownerDocument.createElement('pre');
    pre.createEl('code', { text: this.own.source + this.newline });
    return pre;
  }

  private mount(): void {
    const root = this.shown?.containerEl;
    if (!root?.isConnected || root.clientWidth <= 0) return;
    try {
      mountAll(root.ownerDocument, new Set(), root);
      this.move();
    } catch (error) {
      this.fail(error);
    }
  }

  // 줄만 옮겨졌을 때는 그림과 칸의 id를 유지하고 이미 표시한 진단만 옮긴다.
  move(): void {
    const wrapper = this.shown?.containerEl.querySelector<HTMLElement>('.mdv-block[data-own]');
    if (!wrapper) return;
    const delta = this.own.startLine - Number(wrapper.dataset.mdvLine);
    const warnings = resultOf(wrapper)?.block.warnings;
    wrapper.querySelectorAll('.mdv-warnings > li').forEach((li, i) => {
      const warning = warnings?.[i - 1];
      if (warning) li.textContent = formatWarning({ ...warning, line: warning.line + delta });
    });
  }

  async render(path: string, blocks: SourceBlock[], enqueue?: (job: () => void) => void): Promise<void> {
    this.dirty = false;
    const root = this.el.ownerDocument.createElement('div');
    root.className = 'mdv-root';
    root.style.position = 'relative';
    const child = this.child.addChild(new MarkdownRenderChild(root));
    this.pending = child;
    try {
      const slots = findSlots(blocks);
      for (const block of blocks) {
        const wrapper = root.createDiv({ cls: 'mdv-block' });
        wrapper.dataset.mdvId = block.id;
        wrapper.dataset.mdvLine = String(block.startLine);
        wrapper.dataset.mdvSource = block.source;
        const source = wrapper.createDiv({ cls: 'mdv-source' });
        if (block === this.own) {
          wrapper.dataset.own = '';
          source.appendChild(this.fallback());
        } else {
          wrapper.style.cssText =
            'position: absolute; left: -100000px; top: 0; width: 800px; visibility: hidden;';
        }
        const fragments = wrapper.createDiv({ cls: 'mdv-fragments' });
        fragments.hidden = true;
        for (const slot of slots.filter((s) => s.blockId === block.id)) {
          const fragment = fragments.createDiv();
          fragment.dataset.mdvSlot = slot.slotId;
          fragment.dataset.mdvKind = slot.kind;
          const markdown =
            slot.kind === 'image' ? `![](<${slot.source.replace(/[<>\n]/g, '')}>)` : slot.source;
          await MarkdownRenderer.render(this.app, markdown, fragment, path, child);
          if (this.pending !== child) return;
        }
      }

      // 새 조각이 준비될 때까지 지난 그림을 그대로 둔다. 비동기 작업 뒤의 측정도 프레임 예산에 넣는다.
      const commit = (): void => {
        if (this.pending !== child) return;
        this.pending = undefined;
        if (this.shown) this.child.removeChild(this.shown);
        this.shown = child;
        this.el.replaceChildren(root);
        this.mount();
      };
      if (slots.length && enqueue) enqueue(commit);
      else commit();
    } catch (error) {
      if (this.pending === child) this.fail(error);
    }
  }

  cancel(): void {
    if (!this.pending) return;
    this.child.removeChild(this.pending);
    this.pending = undefined;
    this.dirty = true;
  }

  clear(): void {
    this.cancel();
    this.dirty = false;
    if (this.shown) this.child.removeChild(this.shown);
    this.shown = undefined;
    this.el.replaceChildren();
  }

  private fail(error: unknown): void {
    console.error('[mdv] 그리지 못했다', error);
    this.clear();
    this.el.appendChild(this.fallback());
  }

  private cleanup(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resize.disconnect();
    this.intersection?.disconnect();
    this.pending = undefined;
    this.shown = undefined;
    this.unregister();
  }

  dispose(): void {
    this.cleanup();
    this.child.unload();
  }
}
