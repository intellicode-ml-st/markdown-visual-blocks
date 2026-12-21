import { describeBlock, type BlockTraits, type SourceBlock } from '@mdv/engine';
import { findBlocks, type FoundBlock } from '@mdv/markdown';
import type { App, Editor, MarkdownPostProcessorContext } from 'obsidian';
import type { HiddenBlocks } from './hidden';
import { BlockView, UNMATCHED_ID } from './view';

export const folderOf = (path: string): string => path.split('/').slice(0, -1).join('/');

interface Snapshot {
  text: string;
  blocks: FoundBlock[];
  traits: Map<string, BlockTraits>;
  shared: FoundBlock[];
  configs: string[];
  definitions: string[];
  /** 원문마다 문서에 몇 번 나오는가 */
  copies: Map<string, number>;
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
  const copies = new Map<string, number>();
  for (const { source } of blocks) copies.set(source, (copies.get(source) ?? 0) + 1);
  return { text, blocks, traits, shared, configs, definitions, copies };
}

function changed(before: string[], after: string[]): boolean {
  return before.length !== after.length || before.some((source, i) => source !== after[i]);
}

/** 문서에서 쓰이는 선언: 첫 설정 블록과 이름마다 첫 정의 블록. 나머지는 엔진이 중복으로 보고 숨기지 않는다 */
function liveDeclarations(snapshot: Snapshot | undefined): Set<SourceBlock> {
  const live = new Set<SourceBlock>();
  if (!snapshot) return live;
  const names = new Set<string>();
  let config = false;
  for (const block of snapshot.shared) {
    const { role, name } = snapshot.traits.get(block.source)!;
    if (role === 'config' && !config) {
      config = true;
      live.add(block);
    } else if (role === 'define' && name !== undefined && !names.has(name)) {
      names.add(name);
      live.add(block);
    }
  }
  return live;
}

// 울타리 앞에 본문이 추가되거나 다른 블록이 사라져도 원래 자리와 연결한다.
// Obsidian은 원문이 같은 자리를 재사용한다. 이동한 원문을 먼저 찾고 중복은 문서 순서로 잇는다.
function matchBlocks(old: Snapshot | undefined, next: Snapshot): Map<SourceBlock, FoundBlock> {
  const pairs = new Map<SourceBlock, FoundBlock>();
  if (!old) return pairs;
  const before = old.blocks;
  const after = next.blocks;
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
  if (start === end || start === nextEnd) return pairs;
  const edited = before.slice(start, end);
  const replacements = after.slice(start, nextEnd);
  // 같은 원문이 여럿이면 편집 구간 안에서 위치까지 같은 것을 먼저 고른다.
  for (const [i, block] of edited.entries()) {
    const current = replacements[i];
    if (current?.source === block.source) pairs.set(block, current);
  }
  const matched = new Set(pairs.values());
  const pairBy = (key: (block: FoundBlock, snapshot: Snapshot) => string): void => {
    const available = new Map<string, FoundBlock[]>();
    for (let i = replacements.length - 1; i >= 0; i--) {
      const block = replacements[i]!;
      if (matched.has(block)) continue;
      const k = key(block, next);
      if (!available.has(k)) available.set(k, []);
      available.get(k)!.push(block);
    }
    for (const block of edited) {
      if (pairs.has(block)) continue;
      const match = available.get(key(block, old))?.pop();
      if (!match) continue;
      pairs.set(block, match);
      matched.add(match);
    }
  };
  pairBy((block) => block.source);
  pairBy((block, snapshot) => snapshot.traits.get(block.source)!.role);
  // 역할까지 바뀐 경우에도 개수가 같으면 나머지를 문서 순서로 잇는다.
  if (end === nextEnd) pairBy(() => '');
  return pairs;
}

type Job = () => void | Promise<void>;

/** 한 창에서 여러 문서가 함께 쓰는 프레임 예산. 다른 창이 최소화돼도 계속 그린다. */
class Frames {
  constructor(private host: Window) {}
  private jobs = new Map<BlockView, Job>();
  private frame?: number;

  put(view: BlockView, job: Job): void {
    this.jobs.set(view, job);
    this.frame ??= this.host.requestAnimationFrame(this.run);
  }

  remove(view: BlockView): void {
    this.jobs.delete(view);
    if (!this.jobs.size && this.frame !== undefined) {
      this.host.cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
  }

  private run = (): void => {
    this.frame = undefined;
    const start = performance.now();
    for (const [view, job] of this.jobs) {
      this.jobs.delete(view);
      try {
        job()?.catch((error) => view.fail(error));
      } catch (error) {
        view.fail(error);
      }
      if (performance.now() - start >= 8) break;
    }
    if (this.jobs.size) this.frame ??= this.host.requestAnimationFrame(this.run);
  };
}

class DocumentViews {
  private views = new Set<BlockView>();
  private snapshot?: Snapshot;
  private initial?: Promise<string | undefined>;
  private timer?: number;
  private revision = 0;
  private savedRead?: Promise<string | undefined>;
  private pending?: { text: string; snapshot?: Snapshot };

  constructor(
    private app: App,
    private path: string,
    private read: (path: string, saved: boolean) => Promise<string | undefined>,
    private frames: WeakMap<Window, Frames>,
    private empty: (path: string) => void,
    private hidden: HiddenBlocks,
  ) {}

  private queue(view: BlockView): Frames {
    const host = view.host;
    let frames = this.frames.get(host);
    if (!frames) this.frames.set(host, (frames = new Frames(host)));
    return frames;
  }

  rename(path: string): void {
    const moved = folderOf(this.path) !== folderOf(path);
    this.path = path;
    if (this.savedRead) void this.saved();
    if (!moved) return;
    for (const view of this.views) {
      if (!view.hasSlots) continue;
      this.frames.get(view.host)?.remove(view);
      view.cancel();
      view.dirty = true;
      this.schedule(view);
    }
  }

  async add(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const view = new BlockView(
      this.app,
      source,
      el,
      ctx,
      () => this.schedule(view),
      () => {
        this.frames.get(view.host)?.remove(view);
        this.views.delete(view);
        if (!this.views.size) {
          this.cancel();
          this.empty(this.path);
        }
      },
      { display: this.hidden, path: () => this.path },
    );
    this.views.add(view);
    // 읽기 화면이 입력 중 새 자리를 만들면 그 자리만 바로 그린다.
    // 이때 찾은 원문은 같은 편집에서 추가되는 자리와 대기 후 갱신에도 쓴다.
    if (this.pending) {
      const snapshot = (this.pending.snapshot ??= scan(this.pending.text, this.snapshot));
      this.locate(view, snapshot);
      return this.draw(view, true, snapshot);
    }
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
    const source = view.own.source;
    // Live Preview는 목록의 들여쓰기까지 넘길 수 있다. 앞머리를 포함한 원문은
    // 여는 줄까지 맞을 때만 인정하고, 다른 줄에서는 앞머리를 뺀 본문으로만 찾는다.
    const own =
      blocks.find((b) => b.open === line && (b.source === source || b.rawSource === source)) ??
      blocks.find((b) => b.source === source);
    if (own) view.own = own;
  }

  private schedule(view: BlockView): void {
    if (view.visible && view.dirty && this.snapshot && this.timer === undefined)
      this.queue(view).put(view, () => this.draw(view, false));
  }

  private async draw(view: BlockView, initial: boolean, snapshot = this.snapshot!): Promise<void> {
    if (!view.dirty || (!initial && !view.visible)) return;
    const { shared, traits } = snapshot;
    const own = view.own;
    const role = traits.get(own.source) ?? describeBlock(own.source);
    const blocks: SourceBlock[] = shared.filter(
      (b) => role.refers || traits.get(b.source)!.role === 'config',
    );
    if (!blocks.includes(own)) {
      const index = blocks.findIndex((b) => b.startLine > own.startLine);
      blocks.splice(index < 0 ? blocks.length : index, 0, own);
    }
    view.documentBlocks = snapshot.blocks;
    view.copies = snapshot.copies.get(own.source) ?? 0;
    await view.render(this.path, blocks, initial ? undefined : (job) => this.queue(view).put(view, job));
  }

  async saved(): Promise<void> {
    // 편집 중에도 읽는다. 편집을 뒤따른 같은 글의 저장은 change 가 그냥 넘기고,
    // 열린 편집기보다 오래된 저장본은 읽는 쪽(textOf)이 버린다. 편집기를 닫은 뒤의 바깥 변경은 반영한다.
    const read = (this.savedRead = this.read(this.path, true));
    try {
      const text = await read;
      if (read === this.savedRead && text !== undefined) this.change(text, false);
    } catch (error) {
      if (read === this.savedRead) console.error('[mdv] 문서 변경을 읽지 못했다', error);
    } finally {
      if (read === this.savedRead) this.savedRead = undefined;
    }
  }

  change(text: string, editing = true): void {
    if (editing) this.savedRead = undefined;
    if (text === (this.pending?.text ?? this.snapshot?.text)) return;
    this.cancel();
    this.pending = { text };
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      const next = this.pending?.snapshot ?? scan(text, this.snapshot);
      this.pending = undefined;
      this.update(next);
      for (const view of this.views) this.schedule(view);
    }, 150);
  }

  private update(next: Snapshot): void {
    const old = this.snapshot;
    this.snapshot = next;
    const pairs = matchBlocks(old, next);
    const byLine = new Map(next.blocks.map((block) => [block.open, block]));
    const prepared = new Set<SourceBlock>(next.blocks);
    const config = changed(old?.configs ?? [], next.configs);
    const definitions = changed(old?.definitions ?? [], next.definitions);
    const live = { before: liveDeclarations(old), after: liveDeclarations(next) };
    // 설정은 처음 나온 것 하나만 쓴다
    const settings = next.shared.find(({ source }) => next.traits.get(source)!.role === 'config');
    // 지난 그림에 쓴 블록은 원문이 같은 짝으로만 옮긴다. 역할만 같은 짝(내용이 바뀐 정의)으로 옮기면
    // 그 정의 안의 경고 줄이 엉뚱한 곳을 가리킨다. 그런 자리는 다시 그린 뒤에 맞춘다
    const moved = new Map([...pairs].filter(([before, after]) => before.source === after.source));
    for (const view of this.views) {
      const prior = view.own;
      const line = view.line();
      const atLine = line === undefined ? undefined : byLine.get(line);
      // 입력 대기 중 새로 그린 자리도 그 뒤에 여는 줄이 확인될 수 있다.
      const current = prepared.has(prior) ? prior : pairs.get(prior);
      if (current) view.own = atLine?.source === prior.source ? atLine : current;
      else if (prior.id === UNMATCHED_ID) this.locate(view, next);
      else {
        // 닫는 울타리가 잠시 없어지면 뒤따르는 블록도 탐색 결과에서 빠질 수 있다.
        // 호스트가 아직 거두지 않은 자리는 원문이 다시 나타날 때 연결한다.
        this.locate(view, next);
        if (view.own === prior) {
          view.showSource();
          continue;
        }
        // 다시 찾은 자리는 늘 다시 그린다. 그리기가 끝날 때까지 옛 위치의 숨김 표시를 남기지 않는다
        view.clearMarker();
        view.dirty = true;
      }
      const own = view.own;
      view.copies = next.copies.get(own.source) ?? 0;
      if (current === prior && own === prior) {
        view.move();
        continue;
      }
      // 같은 원문이어도 여는 줄로 확인한 블록이 다르면 중복 경고 여부가 달라진다.
      const replaced = prior.source !== own.source || (current !== undefined && own !== current);
      if (replaced) {
        view.cancel();
        view.clearMarker();
      }
      if (
        config ||
        replaced ||
        (definitions && (next.traits.get(own.source) ?? describeBlock(own.source)).refers)
      ) {
        view.dirty = true;
        if (replaced) continue;
        // 여기 오는 자리는 원문이 같고 설정이나 정의 목록이 바뀌었다. 앞에 같은 이름의 정의가 생기거나 없어지면
        // 중복 여부가 바뀐다. 다시 그리기(느린 조각)를 기다리지 않고 옛 숨김 표시를 없애고,
        // 그대로인 표시는 줄 이동만 반영한다 (#57)
        if (live.before.has(prior) !== live.after.has(own)) view.clearMarker();
        view.move(moved, prior);
        // 자기 원문이 그대로여도 기대는 정의나 설정이 달라지면 경고가 생겨 숨김이 풀릴 수 있다 (#63)
        if (view.dependsOnChanged(live.after, settings)) view.clearMarker();
      } else view.move(moved, prior);
    }
  }

  private cancel(): void {
    this.savedRead = undefined;
    this.revision++;
    this.initial = undefined;
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = undefined;
    for (const view of this.views) {
      this.frames.get(view.host)?.remove(view);
      view.cancel();
    }
  }

  dispose(): void {
    for (const view of this.views) view.dispose();
  }
}

export class Refresh {
  private documents = new Map<string, DocumentViews>();
  private frames = new WeakMap<Window, Frames>();
  private standalone = new Set<BlockView>();

  constructor(
    private app: App,
    private read: (path: string, saved: boolean) => Promise<string | undefined>,
    private hidden: HiddenBlocks,
  ) {}

  add(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const path = ctx.sourcePath;
    // Canvas 글 카드는 한 경로를 공유해도 서로 다른 문서다.
    if (!path.endsWith('.md')) {
      const view = new BlockView(this.app, source, el, ctx, undefined, () => this.standalone.delete(view));
      this.standalone.add(view);
      return view.render(path, [view.own]);
    }
    let doc = this.documents.get(path);
    if (!doc) {
      doc = new DocumentViews(
        this.app,
        path,
        this.read,
        this.frames,
        (key) => this.documents.delete(key),
        this.hidden,
      );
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

  rename(from: string, to: string): void {
    const doc = this.documents.get(from);
    if (!doc || from === to) return;
    this.documents.delete(from);
    doc.rename(to);
    this.documents.set(to, doc);
  }

  close(path: string): void {
    this.documents.get(path)?.dispose();
  }

  dispose(): void {
    for (const doc of this.documents.values()) doc.dispose();
    for (const view of this.standalone) view.dispose();
  }
}
