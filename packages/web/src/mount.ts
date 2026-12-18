/**
 * 화면 실행부. 문서의 전용 블록 자리를 모아 엔진에 넘기고,
 * 그림을 격리 경계 안에 표시하고, 호스트가 그린 조각을 엔진이 정한 자리에 놓는다.
 * 여러 번 실행되어도 결과가 같다. 호스트의 기능을 부르지 않는다 (의존 규칙 2).
 *
 * 입력이 같은 블록은 엔진도 부르지 않고 화면도 건드리지 않는다 (AD-P001).
 * 조각의 크기가 나중에 바뀌면 그 블록만 다시 배치한다 (R005).
 */
import {
  DEFAULTS,
  formatWarning,
  findSlots,
  render,
  type BlockResult,
  type ColorScheme,
  type HelpContent,
  type ImageTable,
  type Warning,
} from '@mdv/engine';
import { guideStates, installGuides, resetGuides, type GuideState } from './guides';
import { headingIdPrefix, headings, nameHeadings } from './headings';
import { createDomMeasurer } from './domMeasurer';
import { createReuse, fragmentSignature, usesReference, type ReuseInput } from './reuse';

export const BLOCK_SELECTOR = '.mdv-block';
/** 화면 실행부가 블록 자리에 덧붙이는 것들 */
const OUTPUTS = ['mdv-view', 'mdv-warnings', 'mdv-help'];
/** 넓은 창에서 그림을 키우는 한도. 글자가 본문보다 지나치게 커지지 않게 한다 */
export const MAX_SCALE = 1.5;

function px(value: number): string {
  return `${value}px`;
}

/** 경고의 두 등급. 그렸지만 알릴 것이 있는 경우와, 그리지 못한 경우 */
const GRADES = {
  recoverable: { band: '#d29922', tint: 'rgba(210, 153, 34, 0.14)' },
  fatal: { band: '#d1242f', tint: 'rgba(209, 36, 47, 0.14)' },
};

function warningList(doc: Document, warnings: Warning[]): HTMLElement {
  const errors = warnings.filter((w) => w.severity === 'fatal').length;
  const fatal = errors > 0;
  const grade = fatal ? GRADES.fatal : GRADES.recoverable;
  const list = doc.createElement('ul');
  list.className = `mdv-warnings mdv-${fatal ? 'fatal' : 'recoverable'}`;
  list.setAttribute('role', 'status');
  // 연한 배경과 왼쪽 색 띠. 글자색은 테마를 따른다 (확인 지점 1의 결정).
  // 고정폭 글꼴과 머리 줄로, 그림의 일부가 아니라 도구가 낸 진단임을 드러낸다 (확인 지점 3의 지적)
  list.style.cssText = `list-style: none; margin: 0 0 ${DEFAULTS.margin}px; padding: 8px 12px; border-left: 4px solid ${grade.band}; background: ${grade.tint}; border-radius: 0 4px 4px 0; font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;`;
  const title = doc.createElement('li');
  const counts = [
    errors > 0 ? `오류 ${errors}건` : '',
    warnings.length > errors ? `경고 ${warnings.length - errors}건` : '',
  ]
    .filter(Boolean)
    .join(', ');
  title.textContent = fatal
    ? `MDV 진단: ${counts}. 블록 렌더링 실패, 원본 코드를 표시함.`
    : `MDV 진단: ${counts}.`;
  title.style.fontWeight = '600';
  list.appendChild(title);
  for (const warning of warnings) {
    const item = doc.createElement('li');
    item.textContent = formatWarning(warning);
    list.appendChild(item);
  }
  return list;
}

/** /help 블록의 안내. 간추린 문법과, 종류마다 예제와 그 그림 */
function helpPanel(doc: Document, help: HelpContent, wrapper: HTMLElement): void {
  const panel = doc.createElement('div');
  panel.className = 'mdv-help';
  panel.style.cssText = `margin: 0 0 ${DEFAULTS.margin}px; padding: 12px 14px; border: 1px solid rgba(127, 127, 127, 0.4); border-radius: 6px;`;
  const mono = 'font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;';
  const title = doc.createElement('div');
  title.textContent = 'MDV 도움말';
  title.style.cssText = 'font-weight: 600; margin-bottom: 8px;';
  const summary = doc.createElement('pre');
  summary.textContent = help.summary;
  summary.style.cssText = `${mono} margin: 0 0 12px; white-space: pre; overflow-x: auto; background: none; padding: 0;`;
  const grid = doc.createElement('div');
  grid.style.cssText =
    'display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px;';
  panel.append(title, summary, grid);
  // 그림의 자리를 재려면 화면에 붙어 있어야 한다
  wrapper.appendChild(panel);
  for (const example of help.examples) {
    const card = doc.createElement('div');
    card.style.cssText =
      'border: 1px dashed rgba(127, 127, 127, 0.4); border-radius: 6px; padding: 8px 10px;';
    const code = doc.createElement('pre');
    code.textContent = example.source;
    code.style.cssText = `${mono} margin: 0 0 6px; background: none; padding: 0; white-space: pre-wrap;`;
    card.appendChild(code);
    grid.appendChild(card);
    if (!example.svg) continue;
    const host = doc.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const parsed = new DOMParser().parseFromString(example.svg, 'image/svg+xml');
    const svg = doc.importNode(parsed.documentElement, true) as unknown as SVGSVGElement;
    shadow.appendChild(svg);
    card.appendChild(host);
    // 그림은 넓은 판의 가운데에 그려져 있다. 그려진 부분만 잘라 제 크기로 보인다
    const box = svg.getBBox();
    if (box.width > 0 && box.height > 0) {
      const pad = 4;
      svg.setAttribute(
        'viewBox',
        `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`,
      );
      svg.setAttribute('width', String(box.width + pad * 2));
      svg.setAttribute('height', String(box.height + pad * 2));
      svg.style.cssText = 'max-width: 100%; height: auto; display: block;';
    }
  }
}

/**
 * 그림 전체를 창 폭에 맞춰 줄이거나 키운다. 엔진을 다시 부르지 않는다.
 * 배치는 언제나 기준 폭에서 한 것이라 줄바꿈과 자리가 창 크기와 무관하다.
 */
function fit(view: HTMLElement): void {
  const canvas = view.firstElementChild as HTMLElement | null;
  if (!canvas) return;
  const available = view.clientWidth;
  const scale = available > 0 ? Math.min(MAX_SCALE, available / DEFAULTS.baseWidth) : 1;
  canvas.style.transform = scale === 1 ? '' : `scale(${scale})`;
  view.style.height = px(canvas.offsetHeight * scale);
  const guides = view.querySelector<HTMLElement>('.mdv-guides');
  if (guides) guides.style.width = px(DEFAULTS.baseWidth * scale);
}

export function refitAll(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.mdv-view').forEach(fit);
}

/** 표시 범위는 블록 번호나 경로가 아니라 호스트가 지정한 DOM 노드로 나눈다. */
// 마지막 감시가 끝나도 DOM에 남은 문서가 상위 문서에 합쳐지지 않게 경계만 남긴다.
const scopes = new WeakMap<ParentNode, Scope | null>();
const ratiosByDocument = new WeakMap<Document, Map<string, number>>();
const owners = new WeakMap<HTMLElement, Scope>();
const MAX_REFLOWS = 8;

function nearestScope(node: Node | null): Scope | null {
  for (let parent = node; parent; parent = parent.parentNode) {
    const scope = scopes.get(parent as ParentNode);
    if (scope !== undefined) return scope;
  }
  return null;
}

class Scope {
  readonly host;
  readonly imageRatios = new Map<string, number>();
  readonly sharedRatios: Map<string, number>;
  readonly failedImages = new WeakMap<Element, { input: string; slots: Set<string> }>();
  readonly reflows = new WeakMap<Element, number>();
  readonly reuses = new Map<string, ReturnType<typeof createReuse>>();
  readonly drawings = new Map<HTMLElement, AbortController>();
  readonly pending = new Set<HTMLElement>();
  readonly measurements = new WeakMap<Element, { wrapper: HTMLElement; height: number }>();
  readonly resize?: ResizeObserver;
  /** 다음 프레임에 창 폭에 다시 맞출 그림 칸들과, 칸마다 마지막으로 맞추기로 한 폭 */
  readonly fitting = new Set<HTMLElement>();
  readonly fittedWidths = new WeakMap<Element, number>();
  override?: MountOptions;
  observer?: MutationObserver;
  subscribers = 0;
  frame?: number;
  fitFrame?: number;

  constructor(
    readonly doc: Document,
    readonly root: ParentNode,
  ) {
    this.host = doc.defaultView ?? window;
    this.sharedRatios = ratiosByDocument.get(doc) ?? new Map();
    ratiosByDocument.set(doc, this.sharedRatios);
    if (this.host.ResizeObserver) {
      this.resize = new this.host.ResizeObserver((entries) => {
        for (const { target, contentRect } of entries) {
          const measurement = this.measurements.get(target);
          if (!measurement || !target.isConnected) continue;
          const { wrapper, height } = measurement;
          if (!wrapper.contains(target) || !this.owns(wrapper)) continue;
          if (target.classList.contains('mdv-view')) {
            this.scheduleFit(target as HTMLElement, contentRect.width);
            continue;
          }
          const count = this.reflows.get(wrapper) ?? 0;
          if (Math.abs(contentRect.height - height) <= 1 || count >= MAX_REFLOWS) continue;
          this.reflows.set(wrapper, count + 1);
          this.schedule(wrapper);
        }
      });
    }
  }

  // 새로 들어온 자리도 가장 가까운 등록 영역에서만 다룬다.
  owns(node: Node): boolean {
    return nearestScope(node) === this;
  }

  schedule(wrapper?: HTMLElement): void {
    if (scopes.get(this.root) !== this) return;
    if (wrapper) this.pending.add(wrapper);
    if (this.frame !== undefined) return;
    this.frame = this.host.requestAnimationFrame(() => {
      this.frame = undefined;
      if (scopes.get(this.root) !== this) return;
      const force = new Set(this.pending);
      this.pending.clear();
      mountAll(this.doc, force, this.root);
    });
  }

  /**
   * 그림 칸을 다음 프레임에 창 폭에 맞춘다. 관찰 콜백 안에서 맞추면 관찰 중인 칸의 높이가 그 자리에서 바뀌어
   * 브라우저가 같은 프레임에 알리지 못한 변화로 경고한다(ResizeObserver loop). 폭이 그대로인 알림(맞춘 뒤 높이만
   * 바뀐 것)은 건너뛴다
   */
  scheduleFit(view: HTMLElement, width: number): void {
    if (this.fittedWidths.has(view) && this.fittedWidths.get(view) === width) return;
    this.fittedWidths.set(view, width);
    this.fitting.add(view);
    if (this.fitFrame !== undefined) return;
    this.fitFrame = this.host.requestAnimationFrame(() => {
      this.fitFrame = undefined;
      const views = [...this.fitting];
      this.fitting.clear();
      for (const target of views) if (target.isConnected && this.measurements.has(target)) fit(target);
    });
  }

  observe(wrapper: HTMLElement, element: HTMLElement): void {
    if (!this.resize) return;
    this.measurements.set(element, { wrapper, height: element.offsetHeight });
    this.resize.observe(element);
    this.drawings.get(wrapper)!.signal.addEventListener('abort', () => {
      this.measurements.delete(element);
      this.resize?.unobserve?.(element);
    });
  }

  forget(wrapper: HTMLElement): void {
    this.drawings.get(wrapper)?.abort();
    this.drawings.delete(wrapper);
    this.pending.delete(wrapper);
    if (owners.get(wrapper) !== this) return;
    owners.delete(wrapper);
    drawn.delete(wrapper);
    rendered.delete(wrapper);
    this.failedImages.delete(wrapper);
    this.reflows.delete(wrapper);
  }
}

function scopeFor(doc: Document, root: ParentNode): Scope {
  let scope = scopes.get(root);
  if (!scope) {
    // 첫 표시를 기다리지 않고 경계를 적용한다. 그 전에 해제해도 상위 문서는 다시 계산한다.
    if (scope === undefined) nearestScope(root.parentNode)?.schedule();
    scope = new Scope(doc, root);
    scopes.set(root, scope);
  }
  return scope;
}

/**
 * 직접 그린 영역은 호스트가 정리한다. 감시 중이면 마지막 구독자가 정리한다.
 * 화면에 남은 영역은 마지막 그림을 유지한다. 갱신하려면 같은 영역에 mountAll이나 watch를 다시 호출한다.
 */
export function releaseRoot(root: ParentNode): void {
  const scope = scopes.get(root);
  if (!scope || scope.subscribers) return;
  scopes.set(root, null);
  resetGuides(root);
  scope.observer?.disconnect();
  if (scope.frame !== undefined) scope.host.cancelAnimationFrame(scope.frame);
  if (scope.fitFrame !== undefined) scope.host.cancelAnimationFrame(scope.fitFrame);
  scope.fitting.clear();
  for (const wrapper of scope.drawings.keys()) scope.forget(wrapper);
  scope.resize?.disconnect();
}

export function watch(doc: Document, root: ParentNode = doc): () => void {
  const scope = scopeFor(doc, root);
  if (!scope.observer) {
    scope.observer = new scope.host.MutationObserver((records) => {
      // 호스트가 나중에 붙인 ID 중 칸 제목과 겹칠 수 있는 것만 다시 확인한다.
      for (const { type, target } of records) {
        if (type === 'attributes' && !(target as Element).matches(headingIdSelector)) continue;
        if (!scope.owns(target)) continue;
        scope.schedule();
        break;
      }
    });
    scope.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['id'],
    });
    scope.schedule();
  }
  scope.subscribers++;
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (--scope.subscribers === 0) releaseRoot(root);
  };
}

function prepareImages(
  scope: Scope,
  slot: HTMLElement,
  wrapper: HTMLElement,
  slotId: string,
  ratios: string[],
): void {
  const { imageRatios, sharedRatios, failedImages } = scope;
  const signal = scope.drawings.get(wrapper)!.signal;
  slot.querySelectorAll<HTMLElement>('p').forEach((p) => {
    p.style.margin = '0';
  });
  slot.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.style.display = 'block';
    img.style.width = '100%';
    img.style.maxWidth = 'none';
    img.style.height = 'auto';
    const known = sharedRatios.get(img.src) ?? imageRatios.get(img.src);
    if (known !== undefined) img.style.aspectRatio = String(known);
    const learn = (late: boolean): void => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      imageRatios.set(img.src, ratio);
      if (ratio === known) return;
      // 파일 주소별 비율만 같은 창에서 공유한다. 변환용 이미지 원문은 창에 남기지 않는다.
      if (img.src && !img.src.startsWith('data:')) {
        if (sharedRatios.size >= 500) sharedRatios.clear();
        sharedRatios.set(img.src, ratio);
      }
      if (late) scope.schedule(wrapper);
      else img.style.aspectRatio = String(ratio);
    };
    if (img.complete) learn(false);
    else img.addEventListener('load', () => learn(true), { once: true, signal });
    ratios.push(img.style.aspectRatio);
    img.addEventListener(
      'error',
      () => {
        const failed = failedImages.get(wrapper);
        // 이미 알린 자리는 다시 알리지 않는다. 다시 그릴 때마다 새 복사본이 같은 실패를 알려 온다
        if (!failed || failed.slots.has(slotId)) return;
        failed.slots.add(slotId);
        scope.schedule(wrapper);
      },
      { once: true, signal },
    );
  });
}

/** 자리가 정해진 뒤: 이미지는 자리 안에 비율을 지켜 들어간다 */
function settleImages(slot: HTMLElement): void {
  slot.querySelectorAll<HTMLElement>('.mdv-slot-body, p').forEach((box) => {
    box.style.height = '100%';
  });
  slot.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.style.aspectRatio = '';
    img.style.height = '100%';
    img.style.objectFit = 'contain';
  });
}

/**
 * 호스트마다 다른 사정을 받는 자리. 화면 공통부는 호스트를 모르므로 어댑터가 채운다 (의존 규칙 2).
 */
export interface MountOptions {
  /** 조각의 복사본을 칸에 놓기 전에 손본다. 호스트가 조각에 씌운 포장을 칸에 맞게 고칠 때 쓴다 */
  prepareClone?: (body: HTMLElement) => void;
  /** 지정하지 않은 색의 기준. 없으면 호스트의 테마를 따른다. 이미지로 저장할 때는 fixed */
  colors?: ColorScheme;
  guides?: false | ((wrapper: HTMLElement) => GuideState | undefined);
}
let options: MountOptions = {};
export function configure(next: MountOptions): void {
  options = next;
}
/** 진단용 집계. 엔진을 부른 횟수와 그때 넘긴 블록 수 */
export const stats = { engineCalls: 0, blocksRendered: 0, mounts: 0 };

/** 블록 자리마다 마지막으로 그린 입력. 호스트가 자리를 새로 만들면 항목이 없으므로 다시 그린다 */
const drawn = new WeakMap<Element, { key: string; ratios: string[]; guide?: GuideState }>();
/** 블록 자리마다 마지막으로 그린 결과와 칸. 이미지로 저장할 때 쓴다 */
const rendered = new WeakMap<Element, { block: BlockResult; slots: Map<string, HTMLElement> }>();
export function resultOf(
  wrapper: HTMLElement,
): { block: BlockResult; slots: Map<string, HTMLElement> } | undefined {
  return rendered.get(wrapper);
}
const hasOutputElement = (wrapper: HTMLElement): boolean =>
  Array.from(wrapper.children).some((c) => OUTPUTS.some((name) => c.classList.contains(name)));

/** 처리를 마쳤지만 붙일 것이 없는 자리 (원문을 그대로 보이는 설정 블록). 이것도 끝난 것이다 */
const bare = new WeakSet<Element>();

const hasOutput = (wrapper: HTMLElement): boolean =>
  wrapper.dataset.mdvHidden === 'true' ||
  bare.has(wrapper) ||
  Array.from(wrapper.children).some((c) => OUTPUTS.some((name) => c.classList.contains(name)));

// 호스트가 숨은 조각을 복원할 수 있으므로 재사용 여부를 판단하기 전에 처리한다.
function prepareFragments(wrapper: HTMLElement): string {
  const fragments = wrapper.querySelector<HTMLElement>('.mdv-fragments');
  if (!fragments) return '';
  const names: string[] = [];
  fragments.querySelectorAll<HTMLElement>(headings).forEach((heading) => {
    if (heading.id) {
      heading.dataset.mdvHeading = heading.id;
      heading.removeAttribute('id');
    }
    names.push(heading.dataset.mdvHeading ?? '');
  });
  const signature = fragmentSignature(fragments.innerHTML);
  return names.length ? signature + SEP + JSON.stringify(names) : signature;
}

const headingIdSelector = `[id^="${headingIdPrefix}"]`;

// 첫 표시 뒤 본문과 ID가 겹친 사본만 다시 만든다.
function conflictingHeadings(doc: Document): Set<HTMLElement> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const nodes = doc.querySelectorAll(headingIdSelector);
  for (const node of nodes) {
    if (seen.has(node.id)) duplicates.add(node.id);
    seen.add(node.id);
  }
  const conflicts = new Set<HTMLElement>();
  for (const node of nodes) {
    if (!duplicates.has(node.id) || !node.matches(headings)) continue;
    const wrapper = node.closest('.mdv-view')?.closest<HTMLElement>(BLOCK_SELECTOR);
    if (wrapper) conflicts.add(wrapper);
  }
  return conflicts;
}

const SEP = '\u0000';

/**
 * root: 한 문서로 볼 범위. 기본은 화면의 문서 전체다.
 * 화면 하나에 여러 문서가 놓이거나 블록이 따로따로 그려지는 호스트에서는 어댑터가 범위를 준다
 */
export function mountAll(
  doc: Document,
  force: ReadonlySet<HTMLElement> = new Set(),
  root: ParentNode = doc,
  override?: MountOptions,
): void {
  const scope = scopeFor(doc, root);
  if (override) scope.override = override;
  const opts = { ...options, ...scope.override };
  const { failedImages, reflows, reuses } = scope;
  const wrappers = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter((w) =>
    scope.owns(w),
  );
  const current = new Set(wrappers);
  for (const old of scope.drawings.keys()) if (!current.has(old)) scope.forget(old);
  for (const wrapper of wrappers) {
    const prior = owners.get(wrapper);
    if (prior && prior !== scope) {
      prior.forget(wrapper);
      // 옮긴 정의와 설정은 이전 문서에 남은 블록에도 영향을 준다.
      prior.schedule();
    }
  }
  // 본문 제목이 들어온 범위에 블록이 없어도 다른 범위의 사본과 겹칠 수 있다.
  // 소유 범위가 충돌을 다시 확인하게 하되 배치까지 강제로 다시 재지는 않는다.
  const conflicts = root.querySelector(headingIdSelector) ? conflictingHeadings(doc) : undefined;
  conflicts?.forEach((wrapper) => {
    const owner = owners.get(wrapper);
    if (owner && owner !== scope) owner.schedule();
  });
  if (!wrappers.length) {
    resetGuides(root);
    return;
  }

  const inputs: ReuseInput[] = wrappers.map((wrapper) => ({
    id: wrapper.dataset.mdvId ?? '',
    source: wrapper.dataset.mdvSource ?? '',
    startLine: Number(wrapper.dataset.mdvLine ?? 0),
    fragments: prepareFragments(wrapper),
  }));
  // 블록의 내용이 바뀌면 지난 실패는 잊는다. 경로를 고쳤을 수 있다
  wrappers.forEach((wrapper, i) => {
    const input = `${inputs[i]!.id}${SEP}${inputs[i]!.source}${SEP}${inputs[i]!.fragments}`;
    if (failedImages.get(wrapper)?.input !== input) failedImages.set(wrapper, { input, slots: new Set() });
  });
  const failedSlots = new Set(wrappers.flatMap((wrapper) => [...failedImages.get(wrapper)!.slots]));
  // 불러오지 못한 이미지의 원문을 엔진에 "없음"으로 알린다. 그 자리에 경고가 붙는다
  const missing: ImageTable = {};
  if (failedSlots.size > 0) {
    for (const slot of findSlots(inputs))
      if (failedSlots.has(slot.slotId)) missing[slot.source.trim()] = null;
  }
  const scheme = (opts.colors ?? 'host') + (opts.guides === false ? '-export' : '');
  let reuse = reuses.get(scheme);
  if (!reuse) reuses.set(scheme, (reuse = createReuse()));
  // 실패한 이미지의 결과를 같은 원문의 정상 블록이 재사용하지 않게 한다.
  inputs.forEach((input, i) => {
    input.fragments += SEP + [...failedImages.get(wrappers[i]!)!.slots].join(',');
  });
  const positions = inputs
    .filter((input) => usesReference(input.source))
    .map((input) => [input.id, input.startLine]);
  const groupPositions = JSON.stringify(positions);
  const contentKeys = reuse.keysOf(inputs);
  const keys = contentKeys.map(
    (key, i) =>
      `${key}${SEP}${usesReference(inputs[i]!.source) ? groupPositions : ''}${SEP}${inputs[i]!.id}${SEP}${inputs[i]!.startLine}${SEP}${scheme}`,
  );

  const states =
    opts.guides === undefined
      ? guideStates(root, inputs)
      : wrappers.map((w) => (opts.guides ? opts.guides(w) : undefined));
  // 일부 요소만 교체되면 같은 위치와 원문에도 다른 블록의 가이드가 연결될 수 있다.
  const dirty = wrappers.map((w, i) => {
    const last = drawn.get(w);
    return (
      force.has(w) ||
      last?.key !== keys[i] ||
      last?.guide !== states[i] ||
      !hasOutput(w) ||
      !!conflicts?.has(w)
    );
  });
  if (!dirty.includes(true)) return;

  // 정의와 사용 블록은 한 묶음이다. 강제 측정이나 새 이미지 사본의 비율로
  // 묶음 전체를 다시 잴 수 있으므로 나머지 칸도 측정할 수 있게 준비한다.
  if (
    wrappers.some(
      (w, i) =>
        dirty[i] &&
        usesReference(inputs[i]!.source) &&
        (force.has(w) || w.querySelector('.mdv-fragments [data-mdv-kind="image"]')),
    )
  ) {
    inputs.forEach((input, i) => {
      if (usesReference(input.source)) dirty[i] = true;
    });
  }

  stats.mounts += 1;

  const slotElements = new Map<string, HTMLElement>();
  const views = new Map<HTMLElement, HTMLElement>();
  const ratios = wrappers.map((w, i) => (dirty[i] ? [] : drawn.get(w)!.ratios));

  wrappers.forEach((wrapper, index) => {
    if (!dirty[index]) return;
    if (drawn.get(wrapper)?.key !== keys[index]) reflows.delete(wrapper);
    scope.drawings.get(wrapper)?.abort();
    scope.drawings.set(wrapper, new (scope.host.AbortController ?? AbortController)());
    owners.set(wrapper, scope);
    // 지난 실행의 흔적을 지우고 처음 상태에서 다시 시작한다
    Array.from(wrapper.children)
      .filter((c) => OUTPUTS.some((name) => c.classList.contains(name)))
      .forEach((old) => old.remove());

    // view 는 창 폭에 맞춰 줄어들고 커지는 바깥 틀, canvas 는 기준 폭 그대로의 그림판이다
    const view = doc.createElement('div');
    view.className = 'mdv-view';
    view.style.overflow = 'hidden';
    view.style.visibility = 'hidden';
    view.style.marginBottom = px(DEFAULTS.margin);
    const canvas = doc.createElement('div');
    canvas.className = 'mdv-canvas';
    canvas.style.position = 'relative';
    canvas.style.width = px(DEFAULTS.baseWidth);
    canvas.style.transformOrigin = '0 0';
    view.appendChild(canvas);
    views.set(wrapper, view);

    // 조각은 원본을 두고 복사본을 놓는다. 다시 실행되어도 원본이 남아 있다
    wrapper.querySelectorAll<HTMLElement>('.mdv-fragments > [data-mdv-slot]').forEach((fragment) => {
      const slot = doc.createElement('div');
      slot.className = 'mdv-slot';
      slot.style.position = 'absolute';
      slot.style.left = '0';
      slot.style.top = '0';
      slot.style.boxSizing = 'border-box';
      // body 는 내용의 실제 크기를 갖는다. slot 은 엔진이 정한 자리다
      const body = doc.createElement('div');
      body.className = 'mdv-slot-body';
      body.style.display = 'flow-root';
      for (const child of Array.from(fragment.childNodes)) body.appendChild(child.cloneNode(true));
      nameHeadings(body, fragment.dataset.mdvSlot ?? '', (id) => !!doc.getElementById(id));
      opts.prepareClone?.(body);
      // 칸의 맨 위와 맨 아래에는 문단 여백을 두지 않는다. 내용이 칸의 가운데에 온다
      if (body.firstElementChild) (body.firstElementChild as HTMLElement).style.marginTop = '0';
      if (body.lastElementChild) (body.lastElementChild as HTMLElement).style.marginBottom = '0';
      slot.appendChild(body);
      if (fragment.dataset.mdvKind === 'image') {
        slot.dataset.mdvKind = 'image';
        prepareImages(scope, slot, wrapper, fragment.dataset.mdvSlot ?? '', ratios[index]!);
      }
      canvas.appendChild(slot);
      slotElements.set(fragment.dataset.mdvSlot ?? '', slot);
    });
    wrapper.appendChild(view);
  });

  // 같은 주소라도 지난 측정 때는 비율을 몰랐거나 파일이 달랐을 수 있다.
  // 화면을 그대로 둔 블록은 다른 영역에서 배운 값이 아닌 그때의 측정값을 쓴다.
  inputs.forEach((input, i) => {
    if (ratios[i]!.length) input.fragments += SEP + JSON.stringify(ratios[i]);
  });
  const results = reuse.run(
    inputs,
    (blocks) => {
      stats.engineCalls += 1;
      stats.blocksRendered += blocks.length;
      return render({
        blocks,
        measurer: createDomMeasurer(doc, slotElements),
        mode: 'embedded',
        includeLayout: opts.guides !== false,
        ...(opts.colors ? { colors: opts.colors } : {}),
        ...(failedSlots.size > 0 ? { images: missing } : {}),
      }).blocks;
    },
    new Set(wrappers.flatMap((w, i) => (force.has(w) ? [inputs[i]!.id] : []))),
  );

  wrappers.forEach((wrapper, index) => {
    if (!dirty[index]) return;
    const block = results[index];
    const view = views.get(wrapper);
    const source = wrapper.querySelector<HTMLElement>('.mdv-source');
    if (!block || !view) return;
    const state = states[index];
    drawn.set(wrapper, { key: keys[index]!, ratios: ratios[index]!, guide: state });
    rendered.set(wrapper, {
      block,
      slots: new Map(
        block.slots.flatMap((p) =>
          slotElements.has(p.slotId) ? [[p.slotId, slotElements.get(p.slotId)!]] : [],
        ),
      ),
    });

    wrapper.style.display = '';
    delete wrapper.dataset.mdvHidden;
    if (block.status === 'hidden') {
      // 숨긴 정의 블록은 자리 전체를 감춘다
      view.remove();
      wrapper.dataset.mdvHidden = 'true';
      wrapper.style.display = 'none';
    } else if (block.status === 'help' && block.help) {
      view.remove();
      helpPanel(doc, block.help, wrapper);
      if (source) source.style.display = 'none';
    } else if (block.status === 'failed' || !block.svg) {
      // 구조를 알 수 없으면 원문을 그대로 두고 경고만 붙인다
      view.remove();
      if (source) source.style.display = '';
    } else {
      const host = doc.createElement('div');
      host.className = 'mdv-host';
      const shadow = host.attachShadow({ mode: 'open' });
      const parsed = new DOMParser().parseFromString(block.svg, 'image/svg+xml');
      shadow.appendChild(doc.importNode(parsed.documentElement, true));
      const canvas = view.firstElementChild as HTMLElement;
      canvas.insertBefore(host, canvas.firstChild);
      canvas.style.height = px(block.height);

      for (const placement of block.slots) {
        const slot = slotElements.get(placement.slotId);
        if (!slot) continue;
        slot.style.left = px(placement.x);
        slot.style.top = px(placement.y);
        slot.style.width = px(placement.width);
        slot.style.height = px(placement.height);
        slot.style.overflow = placement.clip ? 'hidden' : 'visible';
        // 채움색이 있는 칸의 글자는 테마가 아니라 그 색 위에서 읽히는 색을 쓴다
        slot.style.color = placement.color ?? '';
        if (placement.color) {
          // 인라인 코드는 호스트 테마의 배경과 글자색을 따로 갖는다. 채움색 위에서는 함께 맞춘다
          slot.querySelectorAll<HTMLElement>(':not(pre) > code').forEach((code) => {
            code.style.color = 'inherit';
            code.style.backgroundColor = 'rgba(127, 127, 127, 0.18)';
          });
        }
        if (placement.kind === 'image') {
          settleImages(slot);
        } else {
          const body = slot.firstElementChild;
          if (body) {
            scope.observe(wrapper, body as HTMLElement);
          }
        }
      }
      if (source) source.style.display = 'none';
      if (state) installGuides(view, block, state, contentKeys[index]!);
      fit(view);
      scope.observe(wrapper, view);
      view.style.visibility = 'visible';
    }
    if (block.warnings.length > 0) wrapper.appendChild(warningList(doc, block.warnings));
    if (hasOutputElement(wrapper)) bare.delete(wrapper);
    else bare.add(wrapper);
  });
}
