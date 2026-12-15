import { describeBlock, type BlockTraits, type SourceBlock } from '@mdv/engine';
import { findBlocks, type FoundBlock } from '@mdv/markdown';
import type { App, Editor, MarkdownPostProcessorContext } from 'obsidian';
import { BlockView, UNMATCHED_ID } from './view';

interface Snapshot {
  text: string;
  blocks: FoundBlock[];
  traits: Map<string, BlockTraits>;
  shared: FoundBlock[];
  configs: string[];
  definitions: string[];
}

function scan(text: string, previous?: Snapshot): Snapshot {
  const blocks = findBlocks(text);
  const traits = new Map<string, BlockTraits>();
  const configs: string[] = [];
  const definitions: string[] = [];
  const shared = blocks.filter(({ source }) => {
    const role = traits.get(source) ?? previous?.traits.get(source) ?? describeBlock(source);
    traits.set(source, role);
    if (role.role === 'config') configs.push(source);
    if (role.role === 'define') definitions.push(source);
    return role.shared;
  });
  return { text, blocks, traits, shared, configs, definitions };
}

function changed(before: string[], after: string[]): boolean {
  return before.length !== after.length || before.some((source, i) => source !== after[i]);
}

// 울타리 앞에 본문이 추가되거나 다른 블록이 사라져도 원래 자리와 연결한다.
// 양쪽에서 그대로인 블록을 먼저 짝짓고, 개수가 같은 편집 구간은 문서 순서를 따른다.
function matchBlocks(before: FoundBlock[], after: FoundBlock[]): Map<SourceBlock, FoundBlock> {
  const pairs = new Map<SourceBlock, FoundBlock>();
  let start = 0;
  let end = before.length;
  let nextEnd = after.length;
  while (start < Math.min(end, nextEnd) && before[start]!.source === after[start]!.source) {
    pairs.set(before[start]!, after[start]!);
    start++;
  }
  while (end > start && nextEnd > start && before[end - 1]!.source === after[nextEnd - 1]!.source) {
    pairs.set(before[--end]!, after[--nextEnd]!);
  }
  // 정의를 다른 위치로 옮긴 경우에도 사용 블록이 그 정의의 자리를 맡지 않게 한다.
  const bySource = new Map<string, FoundBlock[]>();
  for (let i = nextEnd - 1; i >= start; i--) {
    const block = after[i]!;
    if (!bySource.has(block.source)) bySource.set(block.source, []);
    bySource.get(block.source)!.push(block);
  }
  const edited: FoundBlock[] = [];
  const matched = new Set<FoundBlock>();
  for (let i = start; i < end; i++) {
    const block = before[i]!;
    const match = bySource.get(block.source)?.pop();
    if (match) {
      pairs.set(block, match);
      matched.add(match);
    } else edited.push(block);
  }
  if (end === nextEnd && edited.length) {
    const replacements = after.slice(start, nextEnd).filter((block) => !matched.has(block));
    edited.forEach((block, i) => pairs.set(block, replacements[i]!));
  }
  return pairs;
}

/** 여러 문서가 함께 쓰는 프레임 예산. Markdown을 기다리는 동안 다른 자리를 막지 않는다. */
class Frames {
  private jobs = new Map<BlockView, () => void>();
  private frame?: number;

  put(view: BlockView, job: () => void): void {
    this.jobs.set(view, job);
    this.frame ??= window.requestAnimationFrame(this.run);
  }

  remove(view: BlockView): void {
    this.jobs.delete(view);
    if (!this.jobs.size && this.frame !== undefined) {
      window.cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
  }

  private run = (): void => {
    const start = performance.now();
    for (const [view, job] of this.jobs) {
      this.jobs.delete(view);
      job();
      if (performance.now() - start >= 8) break;
    }
    this.frame = this.jobs.size ? window.requestAnimationFrame(this.run) : undefined;
  };
}

class DocumentViews {
  private views = new Set<BlockView>();
  private snapshot?: Snapshot;
  private initial?: Promise<string | undefined>;
  private timer?: number;
  private revision = 0;
  private savedRead = 0;
  private pendingText?: string;
  private editing = false;

  constructor(
    private app: App,
    readonly path: string,
    private read: (path: string, saved: boolean) => Promise<string | undefined>,
    private frames: Frames,
    private empty: () => void,
  ) {}

  async add(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const view = new BlockView(
      this.app,
      source,
      el,
      ctx,
      () => this.schedule(view),
      () => {
        this.frames.remove(view);
        this.views.delete(view);
        if (!this.views.size) {
          this.cancel();
          this.empty();
        }
      },
    );
    this.views.add(view);
    if (this.timer !== undefined) return;
    if (!this.snapshot) {
      const revision = this.revision;
      try {
        const text = await (this.initial ??= this.read(this.path, false));
        if (revision !== this.revision || !this.views.has(view)) return;
        this.snapshot ??= scan(text ?? '');
      } catch (error) {
        console.error('[mdv] 문서를 읽지 못했다', error);
        this.initial = undefined;
        return;
      }
      this.initial = undefined;
    }
    this.locate(view, this.snapshot);
    await this.draw(view, true);
  }

  private locate(view: BlockView, snapshot: Snapshot): void {
    const line = view.line();
    const blocks = snapshot.blocks;
    const own =
      blocks.find((b) => b.open === line && b.source === view.own.source) ??
      blocks.find((b) => b.source === view.own.source);
    if (own) view.own = own;
  }

  private schedule(view: BlockView): void {
    if (view.visible && view.dirty && this.snapshot && this.timer === undefined)
      this.frames.put(view, () => void this.draw(view, false));
  }

  private async draw(view: BlockView, initial: boolean): Promise<void> {
    if (!view.dirty || (!initial && !view.visible)) return;
    const { shared, traits } = this.snapshot!;
    const own = view.own;
    const role = traits.get(own.source) ?? describeBlock(own.source);
    const blocks: SourceBlock[] = shared.filter(
      (b) => role.refers || traits.get(b.source)!.role === 'config',
    );
    if (!blocks.includes(own)) {
      const index = blocks.findIndex((b) => b.startLine > own.startLine);
      blocks.splice(index < 0 ? blocks.length : index, 0, own);
    }
    await view.render(this.path, blocks, initial ? undefined : (job) => this.frames.put(view, job));
  }

  async saved(): Promise<void> {
    // 저장이 편집을 뒤따를 때 같은 입력으로 진행 중인 Markdown 작업까지 버리지 않는다.
    if (this.editing) return;
    const read = ++this.savedRead;
    try {
      const text = await this.read(this.path, true);
      if (read === this.savedRead && text !== undefined) this.change(text, false);
    } catch (error) {
      console.error('[mdv] 문서 변경을 읽지 못했다', error);
    }
  }

  change(text: string, editing = true): void {
    if (editing) this.savedRead++;
    if (text === (this.pendingText ?? this.snapshot?.text)) {
      if (editing && this.timer !== undefined) this.editing = true;
      return;
    }
    this.cancel();
    this.editing = editing;
    this.pendingText = text;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      this.editing = false;
      this.pendingText = undefined;
      this.update(text);
      for (const view of this.views) this.schedule(view);
    }, 150);
  }

  private update(text: string): void {
    const old = this.snapshot;
    if (old?.text === text) {
      for (const view of this.views) if (view.own.id === UNMATCHED_ID) this.locate(view, old);
      return;
    }
    const next = scan(text, old);
    this.snapshot = next;
    const pairs = matchBlocks(old?.blocks ?? [], next.blocks);
    const config = changed(old?.configs ?? [], next.configs);
    const definitions = changed(old?.definitions ?? [], next.definitions);
    for (const view of this.views) {
      const prior = view.own;
      const current = pairs.get(prior);
      if (current) view.own = current;
      else if (prior.id === UNMATCHED_ID) this.locate(view, next);
      else {
        // 닫는 울타리가 잠시 없어지면 뒤따르는 블록도 탐색 결과에서 빠질 수 있다.
        // 호스트가 아직 거두지 않은 자리는 원문이 다시 나타날 때 연결한다.
        this.locate(view, next);
        if (view.own === prior) {
          view.clear();
          continue;
        }
        view.dirty = true;
      }
      const own = view.own;
      if (
        config ||
        prior.source !== own.source ||
        (definitions && (next.traits.get(own.source) ?? describeBlock(own.source)).refers)
      ) {
        view.dirty = true;
      } else if (prior.startLine !== own.startLine) view.move();
    }
  }

  private cancel(): void {
    this.savedRead++;
    this.revision++;
    this.initial = undefined;
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.pendingText = undefined;
    for (const view of this.views) {
      this.frames.remove(view);
      view.cancel();
    }
  }

  dispose(): void {
    for (const view of this.views) view.dispose();
  }
}

export class Refresh {
  private documents = new Map<string, DocumentViews>();
  private frames = new Frames();

  constructor(
    private app: App,
    private read: (path: string, saved: boolean) => Promise<string | undefined>,
  ) {}

  add(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const path = ctx.sourcePath;
    let doc = this.documents.get(path);
    if (!doc) {
      doc = new DocumentViews(this.app, path, this.read, this.frames, () => this.documents.delete(path));
      this.documents.set(path, doc);
    }
    return doc.add(source, el, ctx);
  }

  edit(path: string, editor: Editor): void {
    this.documents.get(path)?.change(editor.getValue());
  }

  saved(path: string): void {
    void this.documents.get(path)?.saved();
  }

  close(path: string): void {
    this.documents.get(path)?.dispose();
  }

  dispose(): void {
    for (const doc of this.documents.values()) doc.dispose();
  }
}
