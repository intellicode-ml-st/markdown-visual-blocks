import type { BlockResult, Box, LayoutNode, Location, SourceBlock } from '@mdv/engine';

export interface GuideState {
  enabled: boolean;
  /** 줄 번호만 바뀐 경우 같은 배치 순서의 영역을 다시 고정한다. */
  pin?: { key: string; index: number };
  onToggle?: (enabled: boolean) => void;
  locate?: (source: Location) => number;
  refresh?: () => void;
}

// 한 문서 안의 같은 원문도 각자 상태를 갖는다.
const sessions = new WeakMap<ParentNode, { id: string; source: string; state: GuideState }[]>();
export function resetGuides(root: ParentNode): void {
  sessions.delete(root);
}

export function guideStates(root: ParentNode, blocks: SourceBlock[]): GuideState[] {
  const old = sessions.get(root) ?? [];
  const byId = new Map(old.map((entry) => [entry.id, entry]));
  const used = new Set<GuideState>();
  const take = (state?: GuideState) => {
    if (!state || used.has(state)) return undefined;
    used.add(state);
    return state;
  };
  // id는 울타리의 줄 번호라 앞에 블록을 넣으면 다른 블록의 옛 id와 겹친다.
  // 같은 원문의 개수가 그대로면 등장 순서를 지키고, 개수가 바뀐 경우에만 위치를 우선한다.
  const counts = new Map<string, number>();
  for (const { source } of blocks) counts.set(source, (counts.get(source) ?? 0) + 1);
  const available = new Map<string, GuideState[]>();
  for (let i = old.length - 1; i >= 0; i--) {
    const { source, state } = old[i]!;
    if (!available.has(source)) available.set(source, []);
    available.get(source)!.push(state);
  }
  const same = blocks.map(({ id, source }) => {
    if (available.get(source)?.length === counts.get(source)) return undefined;
    const prior = byId.get(id);
    return prior?.source === source ? take(prior.state) : undefined;
  });
  blocks.forEach(({ source }, i) => {
    if (same[i]) return;
    const queue = available.get(source);
    while (queue?.length && !same[i]) same[i] = take(queue.pop());
  });
  const next = blocks.map(({ id, source }, i) => ({
    id,
    source,
    state: same[i] ?? take(old[i]?.state) ?? { enabled: false },
  }));
  sessions.set(root, next);
  return next.map((b) => b.state);
}

const css = `
:host {position:absolute; inset:0; max-width:100%; pointer-events:none; z-index:2; font:12px/1.45 system-ui,sans-serif}
@media print { :host {display:none!important} }
button,output {background:#17243a;color:#fff;border:1px solid #ffffff55;border-radius:5px;font:inherit;box-shadow:0 1px 4px #0002}
button {cursor:pointer;padding:3px 8px;pointer-events:auto}
button:focus-visible {outline:2px solid #0996fc;outline-offset:1px}
button:hover, button[aria-pressed=true] {background:#1657ae}
.name {position:fixed;inset:auto;margin:0;z-index:3;pointer-events:none;box-sizing:border-box;
  width:max-content;max-width:min(32rem,calc(100vw - 24px));white-space:normal;overflow-wrap:anywhere;
  padding:4px 8px;border:1px solid #ffffff55;border-radius:5px;background:#173459;color:white;
  box-shadow:0 2px 8px #0003;font:600 12px/1.45 system-ui,sans-serif}
.toggle {position:absolute;z-index:1;top:2px;right:3px}
.toggle[aria-pressed=false]:not(:focus-visible) {opacity:0;pointer-events:none}
:host([hover]) .toggle[aria-pressed=false] {opacity:1;pointer-events:auto}
svg {position:absolute;inset:0;width:100%;height:100%;pointer-events:auto;cursor:crosshair}
rect {vector-effect:non-scaling-stroke}
output {position:absolute;bottom:2px;left:3px;max-width:calc(100% - 12px);padding:2px 5px;overflow:auto;white-space:nowrap}
output button {border:0;padding:1px 4px;text-decoration:underline}
`;
const ns = 'http://www.w3.org/2000/svg';
const color = (n: LayoutNode) => (n.flow === 'row' ? '#ec3587' : '#1678ed');
const labelOf = (n: LayoutNode) =>
  [n.name ? '#' + n.name : '', ...(n.definitions ?? [])].filter(Boolean).join(' · ');
const fmt = (n: number) => Math.round(n * 10) / 10;

// 포인터 오른쪽 아래가 좁으면 반대편으로 옮기고 화면 안에 둔다.
function offset(point: number, size: number, limit: number): string {
  const after = point + 14;
  const before = point - size - 14;
  return Math.max(6, after + size <= limit - 6 ? after : before) + 'px';
}

export function installGuides(view: HTMLElement, block: BlockResult, state: GuideState, key: string): void {
  const doc = view.ownerDocument;
  const host = doc.createElement('div');
  host.className = 'mdv-guides';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = css;
  const toggle = doc.createElement('button');
  toggle.className = 'toggle';
  toggle.type = 'button';
  toggle.textContent = '가이드';
  toggle.title = '레이아웃 가이드';
  const layer = doc.createElementNS(ns, 'svg');
  layer.setAttribute('viewBox', `0 0 ${block.width} ${block.height}`);
  layer.setAttribute('preserveAspectRatio', 'none');
  const detail = doc.createElementNS(ns, 'g');
  detail.style.pointerEvents = 'none';
  const info = doc.createElement('output');
  // 팝오버를 최상위 레이어에 두면 좁은 칸이나 미리보기의 overflow에 잘리지 않는다.
  const tip = doc.createElement('span');
  tip.className = 'name';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual');
  function hideName(): void {
    tip.remove();
  }

  function follow(target: SVGRectElement | HTMLButtonElement, name: string): void {
    if (!name) return;
    const move = (event: PointerEvent) => {
      if (!host.isConnected) return;
      if (tip.textContent !== name) tip.textContent = name;
      if (!tip.isConnected) {
        shadow.append(tip);
        tip.showPopover?.();
      }
      const { width, height } = tip.getBoundingClientRect();
      tip.style.left = offset(event.clientX, width, doc.documentElement.clientWidth);
      tip.style.top = offset(event.clientY, height, doc.documentElement.clientHeight);
    };
    target.onpointerover = move;
    target.onpointermove = move;
    target.onpointerleave = hideName;
    target.onpointercancel = hideName;
  }
  shadow.append(style, toggle);
  view.style.position = 'relative';
  view.append(host);
  view.addEventListener('mouseenter', () => host.setAttribute('hover', ''));
  view.addEventListener('mouseleave', () => {
    host.removeAttribute('hover');
    hideName();
  });

  function rect(parent: SVGElement, box: Box, fill: string, stroke = 'none'): SVGRectElement {
    const el = doc.createElementNS(ns, 'rect');
    for (const [key, value] of Object.entries({
      x: box.x,
      y: box.y,
      width: Math.max(0, box.width),
      height: Math.max(0, box.height),
      fill,
      stroke,
    }))
      el.setAttribute(key, String(value));
    parent.append(el);
    return el;
  }

  const paths: { path: LayoutNode[]; name: string }[] = [];
  let pinned = false;
  let current: LayoutNode[] = [];
  const line = (loc: Location) => state.locate?.(loc) ?? loc.line;
  function select(path: LayoutNode[], pin: boolean): void {
    current = path;
    pinned = pin;
    if (pin) state.pin = { key, index: paths.findIndex((entry) => entry.path.at(-1) === path.at(-1)) };
    else delete state.pin;
    // 좁은 미리보기에서 정보 띠가 영역 선택을 가리지 않게 한다.
    info.style.pointerEvents = pin ? 'auto' : 'none';
    detail.replaceChildren();
    info.replaceChildren();
    const n = path.at(-1);
    if (!n) return;
    path.forEach((ancestor, i) => {
      const crumb = doc.createElement('button');
      crumb.type = 'button';
      const label = labelOf(ancestor);
      crumb.textContent = ancestor.kind + ' L' + line(ancestor.source);
      if (label) {
        crumb.setAttribute('aria-label', label + ' · ' + crumb.textContent);
        follow(crumb, label);
      }
      crumb.onclick = () => {
        hideName();
        select(path.slice(0, i + 1), true);
        toggle.focus({ preventScroll: true });
      };
      if (i) info.append(' › ');
      info.append(crumb);
    });
    const { width, height } = n.frame;
    const { top, left } = n.padding;
    const uses = n.uses.map((loc) => '사용 L' + line(loc)).join(' › ');
    info.append(
      ` ${uses ? '정의 L' + line(n.source) + ' · ' + uses + ' · ' : ''}${fmt(width)} × ${fmt(height)} · padding ${top} ${left} · gap ${n.gap}${pin ? ' · 고정 (Esc)' : ''}`,
    );
    for (const area of n.paddingBoxes) rect(detail, area, '#f2a21350');
    for (const area of n.gapBoxes) rect(detail, area, '#0aaa8050');
    for (const child of n.children) rect(detail, child.frame, color(n) + '11', color(n) + '96');
    const outline = rect(detail, n.frame, 'none', color(n));
    outline.setAttribute('stroke-width', '2');
    outline.setAttribute('stroke-dasharray', '5 3');
  }

  function draw(): void {
    toggle.setAttribute('aria-pressed', String(state.enabled));
    if (!state.enabled) {
      delete state.pin;
      layer.remove();
      hideName();
      info.remove();
      return;
    }
    layer.replaceChildren();
    paths.length = 0;
    function visit(n: LayoutNode, path: LayoutNode[], parentName = ''): void {
      const label = labelOf(n);
      const name = label || parentName;
      if (n.flow || label) {
        path = [...path, n];
        paths.push({ path, name });
      }
      n.children.forEach((child) => visit(child, path, name));
    }
    const nodes = block.layout ?? [];
    nodes.forEach((n) => visit(n, []));
    if (!paths.length) nodes.forEach((n) => paths.push({ path: [n], name: '' }));
    for (const { path, name } of paths) {
      const n = path.at(-1)!;
      const hit = rect(layer, n.frame, 'transparent', n.flow ? color(n) : 'none');
      hit.setAttribute('stroke-dasharray', '5 3');
      follow(hit, name);
      hit.addEventListener('pointerover', () => {
        if (!pinned) select(path, false);
      });
      hit.addEventListener('click', () => {
        select(path, true);
        toggle.focus({ preventScroll: true });
      });
    }
    layer.append(detail);
    shadow.prepend(layer);
    shadow.append(info);
    const saved = state.pin?.key === key ? paths[state.pin.index] : undefined;
    select(saved?.path ?? paths[0]?.path ?? [], !!saved);
  }
  toggle.onclick = () => {
    state.enabled = !state.enabled;
    state.onToggle?.(state.enabled);
    draw();
  };
  shadow.addEventListener('click', (e) => e.stopPropagation());
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pinned) {
      e.stopPropagation();
      select(current, false);
      toggle.focus({ preventScroll: true });
    }
  });
  state.refresh = () => {
    if (state.enabled) select(current, pinned);
  };
  draw();
}
