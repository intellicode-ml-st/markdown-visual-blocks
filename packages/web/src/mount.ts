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
}

export function refitAll(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.mdv-view').forEach(fit);
}

/** 한 번이라도 불러온 이미지의 가로세로 비 (폭/높이). 다시 그릴 때 불러오기를 기다리지 않고 자리를 잡는다 */
const imageRatios = new Map<string, number>();

/** 다시 배치해야 하는 블록 자리. 다음 화면 갱신 때 한꺼번에 처리한다 */
const pending = new Set<HTMLElement>();
/** 블록 자리가 그려진 범위. 문서 전체가 아닌 범위에서 그린 것만 적힌다 */
const roots = new WeakMap<HTMLElement, ParentNode>();
let pendingScheduled = false;
function requestReflow(doc: Document, wrapper: HTMLElement): void {
  pending.add(wrapper);
  if (pendingScheduled) return;
  pendingScheduled = true;
  (doc.defaultView ?? window).requestAnimationFrame(() => {
    pendingScheduled = false;
    const force = new Set(pending);
    pending.clear();
    // 블록 자리마다 자신이 그려진 범위에서 다시 그린다
    const byRoot = new Map<ParentNode, Set<HTMLElement>>();
    for (const wrapper of force) {
      const root = roots.get(wrapper) ?? wrapper.ownerDocument;
      byRoot.set(root, (byRoot.get(root) ?? new Set()).add(wrapper));
    }
    for (const [root, wrappers] of byRoot)
      mountAll(wrappers.values().next().value!.ownerDocument, wrappers, root);
  });
}

/**
 * 이미지 빈자리를 준비한다. 자리의 폭을 채우고 높이는 이미지의 비를 따르게 해 둔다.
 * 아직 불러오지 못한 이미지는 다 불러왔을 때 그 블록을 한 번 다시 배치한다.
 */
/** 블록 자리마다, 호스트가 불러오지 못한 이미지의 빈자리. 엔진에 알려 경고로 올린다 */
const failedImages = new WeakMap<Element, { input: string; slots: Set<string> }>();

function prepareImages(doc: Document, slot: HTMLElement, wrapper: HTMLElement, slotId: string): void {
  slot.querySelectorAll<HTMLElement>('p').forEach((p) => {
    p.style.margin = '0';
  });
  slot.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.style.display = 'block';
    img.style.width = '100%';
    img.style.maxWidth = 'none';
    img.style.height = 'auto';
    const known = imageRatios.get(img.src);
    if (known !== undefined) {
      img.style.aspectRatio = String(known);
      return;
    }
    const learn = (): void => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) return;
      imageRatios.set(img.src, img.naturalWidth / img.naturalHeight);
      requestReflow(doc, wrapper);
    };
    if (img.complete) learn();
    else img.addEventListener('load', learn, { once: true });
    img.addEventListener(
      'error',
      () => {
        const failed = failedImages.get(wrapper);
        // 이미 알린 자리는 다시 알리지 않는다. 다시 그릴 때마다 새 복사본이 같은 실패를 알려 온다
        if (!failed || failed.slots.has(slotId)) return;
        failed.slots.add(slotId);
        requestReflow(doc, wrapper);
      },
      { once: true },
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
}
let options: MountOptions = {};
export function configure(next: MountOptions): void {
  options = next;
}
/** 범위마다 따로 준 설정. 문서 변환처럼 한 범위만 다른 색으로 그릴 때 쓴다. 전체 설정은 건드리지 않는다 */
const rootOptions = new WeakMap<ParentNode, MountOptions>();

/** 진단용 집계. 엔진을 부른 횟수와 그때 넘긴 블록 수 */
export const stats = { engineCalls: 0, blocksRendered: 0, mounts: 0 };

/** 결과 재사용의 기억. 색의 기준이 다르면 그림이 다르므로 기준마다 따로 둔다 */
const reuses = new Map<string, ReturnType<typeof createReuse>>();
function reuseFor(scheme: string): ReturnType<typeof createReuse> {
  let found = reuses.get(scheme);
  if (!found) reuses.set(scheme, (found = createReuse()));
  return found;
}
/** 블록 자리마다 마지막으로 그린 입력. 호스트가 자리를 새로 만들면 항목이 없으므로 다시 그린다 */
const drawn = new WeakMap<Element, string>();
/** 블록 자리마다 마지막으로 그린 결과와 칸. 이미지로 저장할 때 쓴다 */
const rendered = new WeakMap<Element, { block: BlockResult; slots: Map<string, HTMLElement> }>();
export function resultOf(
  wrapper: HTMLElement,
): { block: BlockResult; slots: Map<string, HTMLElement> } | undefined {
  return rendered.get(wrapper);
}
/** 같은 입력에서 크기 변화로 다시 배치한 횟수. 끝없이 되풀이하지 않게 막는다 */
const reflows = new WeakMap<Element, number>();
const MAX_REFLOWS = 8;

const hasOutputElement = (wrapper: HTMLElement): boolean =>
  Array.from(wrapper.children).some((c) => OUTPUTS.some((name) => c.classList.contains(name)));

/** 처리를 마쳤지만 붙일 것이 없는 자리 (원문을 그대로 보이는 설정 블록). 이것도 끝난 것이다 */
const bare = new WeakSet<Element>();

const hasOutput = (wrapper: HTMLElement): boolean =>
  wrapper.dataset.mdvHidden === 'true' ||
  bare.has(wrapper) ||
  Array.from(wrapper.children).some((c) => OUTPUTS.some((name) => c.classList.contains(name)));

/** 조각의 내용 높이가 배치할 때와 달라졌는지 지켜본다 (늦게 그려지는 수식, 도식, 글꼴) */
const bodyHeights = new WeakMap<Element, number>();
const bodyOwners = new WeakMap<Element, HTMLElement>();
let bodyObserver: ResizeObserver | undefined;
let viewObserver: ResizeObserver | undefined;
function observers(doc: Document): { body?: ResizeObserver; view?: ResizeObserver } {
  if (typeof ResizeObserver === 'undefined') return {};
  bodyObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      // 다시 그리면서 떼어 낸 지난 조각도 "크기가 0이 됐다"고 알려 온다. 그것은 변화가 아니다
      if (!entry.target.isConnected) {
        bodyObserver?.unobserve(entry.target);
        continue;
      }
      const before = bodyHeights.get(entry.target);
      const wrapper = bodyOwners.get(entry.target);
      if (before === undefined || !wrapper || !wrapper.isConnected) continue;
      if (Math.abs(entry.contentRect.height - before) <= 1) continue;
      const count = reflows.get(wrapper) ?? 0;
      if (count >= MAX_REFLOWS) continue;
      reflows.set(wrapper, count + 1);
      requestReflow(doc, wrapper);
    }
  });
  viewObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) fit(entry.target as HTMLElement);
  });
  return { body: bodyObserver, view: viewObserver };
}

/**
 * 화면의 내용 변화를 지켜보다가, 아직 그리지 않았거나 호스트가 되돌려 놓은 블록 자리가 있으면 그린다.
 * 호스트가 내용을 채우는 시점과 스크립트가 도는 시점이 엇갈려도 그림이 빠지지 않는다 (가정 A1-6 의 대안).
 * 바뀐 것이 없으면 mountAll 은 엔진도 화면도 건드리지 않는다.
 */
export function watch(doc: Document): void {
  let scheduled = false;
  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    (doc.defaultView ?? window).requestAnimationFrame(() => {
      scheduled = false;
      mountAll(doc);
    });
  };
  new MutationObserver(schedule).observe(doc.documentElement, { childList: true, subtree: true });
  schedule();
}

// 숨은 원본의 제목은 문서 앵커로 등록하지 않는다. 재배치 때도 같은 칸은 같은 이름을 쓴다.
const headingPrefixes = new WeakMap<Element, string>();
let headingSequence = 0;

function cloneFragment(fragment: HTMLElement, body: HTMLElement): void {
  const ids = new Map<string, string>();
  const headings = 'h1,h2,h3,h4,h5,h6';
  fragment.querySelectorAll<HTMLElement>(headings).forEach((heading) => {
    if (!heading.id) return;
    heading.dataset.mdvHeading = heading.id;
    heading.removeAttribute('id');
  });
  for (const child of Array.from(fragment.childNodes)) body.appendChild(child.cloneNode(true));
  body.querySelectorAll<HTMLElement>(headings).forEach((heading, index) => {
    const original = heading.dataset.mdvHeading;
    if (!original) return;
    delete heading.dataset.mdvHeading;
    let prefix = headingPrefixes.get(fragment);
    if (!prefix) {
      prefix = 'mdv-heading-' + ++headingSequence;
      headingPrefixes.set(fragment, prefix);
    }
    let id = prefix + '-' + index;
    while (body.ownerDocument.getElementById(id)) id += '-';
    heading.id = id;
    if (!ids.has(original)) ids.set(original, id);
  });
  if (!ids.size) return;
  body.querySelectorAll('a').forEach((link) => {
    if (link.closest('svg,math')) return;
    for (const name of ['href', 'data-href']) {
      const href = link.getAttribute(name);
      if (!href?.startsWith('#')) continue;
      let key = href.slice(1);
      try {
        key = decodeURIComponent(key);
      } catch {
        /* 잘못된 이스케이프는 원문으로 비교한다. */
      }
      const id = ids.get(key);
      if (id) link.setAttribute(name, '#' + id);
    }
  });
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
  const wrappers = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter(
    // 자신의 범위가 따로 있는 자리는 문서 전체를 그릴 때 건드리지 않는다 (재는 자리의 복사본 등)
    (wrapper) => root !== doc || !roots.has(wrapper),
  );
  if (wrappers.length === 0) return;
  if (root !== doc) {
    wrappers.forEach((wrapper) => roots.set(wrapper, root));
    if (override) rootOptions.set(root, override);
  }
  const opts: MountOptions = { ...options, ...(rootOptions.get(root) ?? {}) };

  const inputs: ReuseInput[] = wrappers.map((wrapper) => ({
    id: wrapper.dataset.mdvId ?? '',
    source: wrapper.dataset.mdvSource ?? '',
    startLine: Number(wrapper.dataset.mdvLine ?? 0),
    fragments: fragmentSignature(wrapper.querySelector('.mdv-fragments')?.innerHTML ?? ''),
  }));
  // 블록의 내용이 바뀌면 지난 실패는 잊는다. 경로를 고쳤을 수 있다
  wrappers.forEach((wrapper, i) => {
    const input = `${inputs[i]!.id}${SEP}${inputs[i]!.source}`;
    if (failedImages.get(wrapper)?.input !== input) failedImages.set(wrapper, { input, slots: new Set() });
  });
  const failedSlots = new Set(wrappers.flatMap((wrapper) => [...failedImages.get(wrapper)!.slots]));
  // 불러오지 못한 이미지의 원문을 엔진에 "없음"으로 알린다. 그 자리에 경고가 붙는다
  const missing: ImageTable = {};
  if (failedSlots.size > 0) {
    for (const slot of findSlots(inputs))
      if (failedSlots.has(slot.slotId)) missing[slot.source.trim()] = null;
  }
  const reuse = reuseFor(opts.colors ?? 'host');
  const keys = reuse
    .keysOf(inputs)
    .map(
      (key, i) =>
        `${key}${SEP}${inputs[i]!.id}${SEP}${inputs[i]!.startLine}${SEP}${opts.colors ?? ''}${SEP}${[...failedImages.get(wrappers[i]!)!.slots].join(',')}`,
    );

  // 정의와 사용 블록은 한 묶음이다. 하나를 다시 배치하면 묶음 전체를 다시 그린다
  const forced = new Set(force);
  if (wrappers.some((w, i) => forced.has(w) && usesReference(inputs[i]!.source))) {
    wrappers.forEach((w, i) => {
      if (usesReference(inputs[i]!.source)) forced.add(w);
    });
  }
  const dirty = wrappers.map((w, i) => forced.has(w) || drawn.get(w) !== keys[i] || !hasOutput(w));
  if (!dirty.includes(true)) return;

  stats.mounts += 1;
  const watching = observers(doc);
  const slotElements = new Map<string, HTMLElement>();
  const views = new Map<HTMLElement, HTMLElement>();

  wrappers.forEach((wrapper, index) => {
    if (!dirty[index]) return;
    if (drawn.get(wrapper) !== keys[index]) reflows.delete(wrapper);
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
      cloneFragment(fragment, body);
      opts.prepareClone?.(body);
      // 칸의 맨 위와 맨 아래에는 문단 여백을 두지 않는다. 내용이 칸의 가운데에 온다
      if (body.firstElementChild) (body.firstElementChild as HTMLElement).style.marginTop = '0';
      if (body.lastElementChild) (body.lastElementChild as HTMLElement).style.marginBottom = '0';
      slot.appendChild(body);
      if (fragment.dataset.mdvKind === 'image') {
        slot.dataset.mdvKind = 'image';
        prepareImages(doc, slot, wrapper, fragment.dataset.mdvSlot ?? '');
      }
      canvas.appendChild(slot);
      slotElements.set(fragment.dataset.mdvSlot ?? '', slot);
    });
    wrapper.appendChild(view);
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
        ...(opts.colors ? { colors: opts.colors } : {}),
        ...(failedSlots.size > 0 ? { images: missing } : {}),
      }).blocks;
    },
    new Set(wrappers.flatMap((w, i) => (forced.has(w) ? [inputs[i]!.id] : []))),
  );

  wrappers.forEach((wrapper, index) => {
    if (!dirty[index]) return;
    const block = results[index];
    const view = views.get(wrapper);
    const source = wrapper.querySelector<HTMLElement>('.mdv-source');
    if (!block || !view) return;
    drawn.set(wrapper, keys[index]!);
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
            bodyHeights.set(body, (body as HTMLElement).offsetHeight);
            bodyOwners.set(body, wrapper);
            watching.body?.observe(body);
          }
        }
      }
      if (source) source.style.display = 'none';
      fit(view);
      watching.view?.observe(view);
      view.style.visibility = 'visible';
    }
    if (block.warnings.length > 0) wrapper.appendChild(warningList(doc, block.warnings));
    if (hasOutputElement(wrapper)) bare.delete(wrapper);
    else bare.add(wrapper);
  });
}
