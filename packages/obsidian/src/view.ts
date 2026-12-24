import { MarkdownRenderChild, MarkdownRenderer, type App, type MarkdownPostProcessorContext } from 'obsidian';
import { findSlots, formatWarning, type SourceBlock } from '@mdv/engine';
import { imageMarkdown } from '@mdv/markdown';
import { guideStates, resetGuides, mountAll, releaseRoot, resultOf, type GuideState } from '@mdv/web';
import type { HiddenBlocks } from './hidden';

// 읽기 화면은 편집할 때 코드 블록 처리기 자체를 교체한다. 같은 창 안의 두 패널도 별도 세션이다.
const panes = new WeakMap<Element, { path: string; blocks: SourceBlock[]; states: GuideState[] }>();

export const UNMATCHED_ID = 'unmatched';

/** 같은 원문이라도 분할 화면마다 수명과 그리는 시점이 다르다. */
export class BlockView {
  own: SourceBlock & { open?: number };
  documentBlocks?: SourceBlock[];
  /** 이 블록을 찾은 문서에서 원문이 같은 블록의 수(자기 포함). 둘 이상이면 여는 줄로만 구별한다 */
  copies = 1;
  visible = true;
  dirty = true;
  hasSlots = false;
  private child: MarkdownRenderChild;
  private pending?: MarkdownRenderChild;
  private shown?: MarkdownRenderChild;
  private resize: ResizeObserver;
  private intersection?: IntersectionObserver;
  private disposed = false;
  private newline: string;
  private marker?: ReturnType<HiddenBlocks['attach']>;
  private positions: { id: string; start: number; current: SourceBlock }[] = [];
  private guides: GuideState = {
    enabled: false,
    locate: (loc) => {
      const position = this.positions.find((p) => p.id === loc.blockId);
      return position ? loc.line + position.current.startLine - position.start : loc.line;
    },
  };

  get host(): Window {
    return this.el.ownerDocument.defaultView ?? window;
  }

  constructor(
    private app: App,
    source: string,
    private el: HTMLElement,
    private ctx: MarkdownPostProcessorContext,
    wake: (() => void) | undefined,
    private unregister: () => void,
    private hidden?: { display: HiddenBlocks; path: () => string },
  ) {
    this.newline = source.endsWith('\n') ? '\n' : '';
    this.own = { id: UNMATCHED_ID, source: source.replace(/\n$/, ''), startLine: 1 };
    this.child = new MarkdownRenderChild(el);
    this.resize = new ResizeObserver(() => this.mount());
    this.resize.observe(el);
    if (wake && typeof IntersectionObserver !== 'undefined') {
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

  private bindGuides(): void {
    const pane = this.el.closest('.markdown-preview-view, .markdown-source-view');
    const blocks = this.documentBlocks;
    if (!pane || !blocks) return;
    const path = this.ctx.sourcePath;
    let session = panes.get(pane);
    if (session?.path !== path) resetGuides(pane);
    if (session?.blocks !== blocks || session.path !== path) {
      session = { path, blocks, states: guideStates(pane, blocks) };
      panes.set(pane, session);
    }
    // 처리기가 새 원문을 먼저 받으면 아직 이전 문서에서 찾을 수 없다.
    // 이 짧은 동안에도 같은 울타리의 상태를 쓰고, 다음 갱신에서 실제 위치를 반영한다.
    const index = blocks.indexOf(this.own);
    const open = index < 0 ? this.line() : undefined;
    const state =
      session.states[open === undefined ? index : blocks.findIndex((b) => b.startLine === open + 2)];
    if (!state) return;
    this.guides.enabled = state.enabled;
    this.guides.onToggle = (enabled) => {
      state.enabled = enabled;
    };
  }

  private mount(): void {
    const root = this.shown?.containerEl;
    if (!root?.isConnected || root.clientWidth <= 0) return;
    try {
      const own = root.querySelector<HTMLElement>('.mdv-block[data-own]')!;
      const initial = !resultOf(own);
      if (initial) this.bindGuides();
      mountAll(root.ownerDocument, new Set(), root, { guides: (w) => (w === own ? this.guides : undefined) });
      // 새 화면에서 재사용한 결과는 사용 블록 기준으로 모든 줄이 이동한다.
      // 정의와 사용 사이의 간격이 다를 수 있으므로 진단이 있는 묶음만 처음 한 번 다시 확인한다.
      if (initial && this.positions.length > 1 && resultOf(own)?.block.warnings.length) {
        mountAll(root.ownerDocument, new Set([own]), root);
      }
      this.move();
    } catch (error) {
      this.fail(error);
    }
  }

  clearMarker(): void {
    this.marker?.dispose();
    this.marker = undefined;
  }

  /** 다시 그릴 때까지 옛 표시를 가린다. 다시 그리면 옛 표시를 버리고 새로 붙인다 */
  veilMarker(): void {
    this.marker?.veil();
  }

  /**
   * 숨긴 정의의 그림이 기댄 정의나 설정이 지금 문서에서 달라졌는가. 살아 있는 선언의 원문과 설정의 원문을 받는다.
   * 펼친 결과는 원문으로만 정해지므로, 기대던 블록이 없어져도 원문이 같은 사본이 살아 있으면 그대로다.
   * 측정한 크기에 달린 경고가 있어서, 다시 그리기 전에는 경고가 생겨 숨김이 풀릴지 엔진도 장담할 수 없다.
   * 그래서 경고는 따지지 않고 기대는 것이 달라졌는지만 본다. 모르면 달라진 것으로 본다 (#63)
   */
  dependsOnChanged(live: ReadonlySet<string>, config: string | undefined): boolean {
    const wrapper = this.shown?.containerEl.querySelector<HTMLElement>('.mdv-block[data-own]');
    const result = wrapper ? resultOf(wrapper)?.block : undefined;
    if (!this.marker || result?.hiddenDeclaration?.role !== 'define') return false;
    const depends = result.dependsOn.map((id) => this.positions.find((pos) => pos.id === id)?.current.source);
    if (depends.some((source) => source === undefined || !live.has(source))) return true;
    // 엔진은 설정이 있으면 정의의 dependsOn에 늘 넣는다. 살아 있는 설정에 기대지 않았으면 그 뒤에 생긴 설정이다
    return config !== undefined && !depends.includes(config);
  }

  private syncMarker(root: HTMLElement, wrapper: HTMLElement): void {
    const declaration = resultOf(wrapper)?.block.hiddenDeclaration;
    // 이미지 오류로 경고가 생기거나 새 원문을 그리는 동안에는 옛 표시를 쓰지 않는다.
    if (!declaration || wrapper.dataset.mdvSource !== this.own.source) {
      this.clearMarker();
      return;
    }
    // 같은 정의나 설정이 여럿이면 여는 줄로 구별할 수 있을 때만 위치를 보인다.
    // 지난 그림의 블록 목록은 다시 그리기 전까지 옛 문서이므로, 지금 문서에서 센 수로 판단한다.
    if (this.copies > 1 && this.line() !== this.own.open) {
      this.clearMarker();
      return;
    }
    if (this.marker) {
      this.marker.update();
      return;
    }
    // 다시 그리기 전에는 같은 원문의 이전 결과에도 표시를 붙이지 않는다.
    if (
      this.dirty ||
      this.pending ||
      !this.hidden ||
      this.own.id === UNMATCHED_ID ||
      !this.el.closest('.markdown-source-view') ||
      this.el.closest('.markdown-preview-view, .markdown-embed')
    )
      return;
    this.marker = this.hidden.display.attach(root, declaration, this, this.hidden.path);
  }

  // 줄만 옮겨졌을 때는 그림과 칸의 id를 유지하고 숨김 표시와 진단만 갱신한다.
  move(pairs?: ReadonlyMap<SourceBlock, SourceBlock>, prior?: SourceBlock): void {
    if (pairs) {
      for (const pos of this.positions) {
        pos.current = pos.current === prior ? this.own : (pairs.get(pos.current) ?? pos.current);
      }
    }
    const root = this.shown?.containerEl;
    if (!root) return;
    const wrapper = root.querySelector<HTMLElement>('.mdv-block[data-own]');
    if (!wrapper) return;
    if (pairs) this.guides.refresh?.();
    this.syncMarker(root, wrapper);
    const warnings = resultOf(wrapper)?.block.warnings;
    if (!warnings?.length) return;
    wrapper.querySelectorAll('.mdv-warnings > li').forEach((li, i) => {
      const warning = warnings[i - 1];
      if (!warning) return;
      // use에 딸린 진단도 실제 오류는 다른 정의 안에서 났을 수 있다.
      const origin = this.positions.find((pos) => pos.start <= warning.line);
      if (!origin) return;
      const line = warning.line + origin.current.startLine - origin.start;
      const text = formatWarning({ ...warning, line });
      if (li.textContent !== text) li.textContent = text;
    });
  }

  async render(path: string, blocks: SourceBlock[], enqueue?: (job: () => void) => void): Promise<void> {
    this.dirty = false;
    const root = this.el.ownerDocument.createElement('div');
    root.className = 'mdv-root';
    root.style.position = 'relative';
    const child = this.child.addChild(new MarkdownRenderChild(root));
    // Obsidian은 DOM에 연결된 자리에서만 Mermaid 등 후처리를 마친다.
    // 새 조각을 준비하는 동안에는 이전 화면을 유지한다.
    const staging = root.ownerDocument.createElement('div');
    staging.className = 'markdown-rendered';
    staging.style.cssText =
      'position: absolute; left: -100000px; top: 0; width: 800px; pointer-events: none;';
    staging.setAttribute('aria-hidden', 'true');
    child.register(() => {
      staging.remove();
      releaseRoot(root);
    });
    this.pending = child;
    try {
      const slots = findSlots(blocks);
      this.hasSlots = slots.length > 0;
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
          const markdown = slot.kind === 'image' ? imageMarkdown(slot.source) : slot.source;
          staging.appendChild(fragment);
          root.ownerDocument.body.appendChild(staging);
          try {
            await MarkdownRenderer.render(this.app, markdown, fragment, path, child);
          } finally {
            staging.remove();
            fragments.appendChild(fragment);
          }
          if (this.pending !== child) return;
        }
      }

      // 새 조각이 준비될 때까지 지난 그림을 그대로 둔다. 비동기 작업 뒤의 측정도 프레임 예산에 넣는다.
      const commit = (): void => {
        if (this.pending !== child) return;
        this.pending = undefined;
        if (this.shown) this.release(this.shown);
        this.shown = child;
        child.register(() => this.clearMarker());
        this.positions = blocks
          .map((current) => ({ id: current.id, start: current.startLine, current }))
          .reverse();
        this.el.replaceChildren(root);
        this.mount();
      };
      if (slots.length && enqueue) enqueue(commit);
      else commit();
    } catch (error) {
      if (this.pending === child || this.shown === child) this.fail(error);
    }
  }

  private release(child: MarkdownRenderChild): void {
    try {
      this.child.removeChild(child);
    } catch (error) {
      console.error('[mdv] 조각을 정리하지 못했다', error);
    }
  }

  cancel(): void {
    if (!this.pending) return;
    this.release(this.pending);
    this.pending = undefined;
    this.dirty = true;
  }

  showSource(): void {
    this.cancel();
    this.dirty = false;
    if (this.shown) this.release(this.shown);
    this.shown = undefined;
    this.positions = [];
    this.hasSlots = false;
    this.el.replaceChildren(this.fallback());
  }

  fail(error: unknown): void {
    console.error('[mdv] 그리지 못했다', error);
    try {
      this.showSource();
    } catch (fallbackError) {
      console.error('[mdv] 원문을 표시하지 못했다', fallbackError);
    }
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
