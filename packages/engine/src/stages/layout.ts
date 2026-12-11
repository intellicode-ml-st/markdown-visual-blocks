/**
 * 3 측정과 배치. 측정기에 크기를 물어 가며 모든 오브젝트의 위치와 크기를 계산한다 (ADR-003, ADR-007).
 * 종류마다 다른 것은 종류 정의의 선언(도형인가 영역인가, 자식을 놓는 방향, 크기 재는 법)으로만 안다.
 *
 * 자식을 놓는 방식은 둘이다 (ADR-016).
 *   나누기: 자리를 칸으로 나누고 자식을 칸에 넣는다.
 *   모으기: 자식을 내용 크기대로 나열해 가운데에 둔다. 자식이 모두 도형이고 @크기가 없을 때의 기본이다.
 */
import { parseAmount, parseAmounts, parseColor, parseRatio, parseSize, type Amount } from '../attrs';
import type { ImageTable, KindDefinition, KindRegistry, LayoutContext } from '../kinds/registry';
import type { Measurer } from '../measurer';
import type {
  Align,
  AstNode,
  Border,
  Insets,
  LaidOutBlock,
  Overflow,
  Paint,
  ParsedBlock,
  PlacedNode,
  PlacedTitle,
  Segment,
  RenderMode,
  Size,
  SizeRequest,
  SlotPlacement,
  SourceValue,
  Style,
  Warning,
} from '../model';
import { readableOn } from '../color';
import { COLORS, type Defaults, type MessageCode } from '../tables';
import { wrapText } from '../text';
import { makeWarning, pushUnique } from '../warn';

export interface LayoutOptions {
  registry: KindRegistry;
  measurer: Measurer;
  mode: RenderMode;
  defaults: Defaults;
  images?: ImageTable;
}

type Attrs = Record<string, SourceValue>;
type Axis = 'width' | 'height';

const EPSILON = 0.01;
const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const OVERFLOWS: readonly Overflow[] = ['clip', 'grow'];
const ARRANGES = ['pack', 'split'] as const;
const WEIGHTS = ['normal', 'bold'] as const;
const BORDERS: readonly Border[] = ['solid', 'dashed', 'dotted', 'none'];
/** 어느 오브젝트에나 적을 수 있는 속성 */
const COMMON_ATTRS = new Set([
  'width',
  'height',
  'padding',
  'gap',
  'font-size',
  'align',
  'overflow',
  'arrange',
  'fill',
  'stroke',
  'border',
  'color',
  'divider',
  'font-weight',
]);
/** 블록 전체에만 적는 속성 */
const BLOCK_ATTRS = ['title', 'ratio', 'background', 'hide'];

const uniform = (value: number): Insets => ({ top: value, right: value, bottom: value, left: value });
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

function shift(placed: PlacedNode, dx: number, dy: number): void {
  placed.box.x += dx;
  placed.box.y += dy;
  for (const extra of [placed.content, placed.frame]) {
    if (!extra) continue;
    extra.x += dx;
    extra.y += dy;
  }
  for (const line of placed.dividers ?? []) {
    line.x1 += dx;
    line.x2 += dx;
    line.y1 += dy;
    line.y2 += dy;
  }
  for (const child of placed.children) shift(child, dx, dy);
}

export function layout(block: ParsedBlock, options: LayoutOptions): LaidOutBlock {
  const { registry, measurer, mode, defaults, images } = options;
  const warnings: Warning[] = [];
  const warn = (code: MessageCode, line: number, arg?: string): void =>
    pushUnique(warnings, makeWarning(code, line, arg));

  // ── 속성 읽기 ──────────────────────────────────────────

  function amountOf(attrs: Attrs, key: string): Amount | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    const amount = parseAmount(attr.value);
    if (!amount) warn('bad-value', attr.line, `${key}: ${attr.value}`);
    return amount;
  }

  /** 기준값에 속성을 적용한다. 0보다 작아지면 0으로 두고 경고한다 (syntax-spec 4절) */
  function applied(attrs: Attrs, key: string, base: number): number {
    const amount = amountOf(attrs, key);
    if (!amount) return base;
    const value = amount.delta ? base + amount.value : amount.value;
    if (value < 0) {
      warn('negative-size', attrs[key]!.line, `${key}: ${attrs[key]!.value}`);
      return 0;
    }
    return value;
  }

  function choice<T extends string>(attrs: Attrs, key: string, allowed: readonly T[]): T | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    if ((allowed as readonly string[]).includes(attr.value)) return attr.value as T;
    warn('bad-value', attr.line, `${key}: ${attr.value}`);
    return undefined;
  }

  function paddingOf(attrs: Attrs, base: Insets): Insets | undefined {
    const attr = attrs['padding'];
    if (!attr) return undefined;
    const amounts = parseAmounts(attr.value);
    if (!amounts || amounts.length > 2) {
      warn('bad-value', attr.line, `padding: ${attr.value}`);
      return undefined;
    }
    const vertical = amounts[0]!;
    const horizontal = amounts[1] ?? vertical;
    const side = (amount: Amount, baseValue: number): number => {
      const value = amount.delta ? baseValue + amount.value : amount.value;
      if (value < 0) warn('negative-size', attr.line, `padding: ${attr.value}`);
      return Math.max(0, value);
    };
    return {
      top: side(vertical, base.top),
      bottom: side(vertical, base.bottom),
      left: side(horizontal, base.left),
      right: side(horizontal, base.right),
    };
  }

  function colorOf(attrs: Attrs, key: string): string | undefined {
    const attr = attrs[key];
    if (!attr) return undefined;
    const color = parseColor(attr.value, COLORS);
    if (!color) warn('bad-value', attr.line, `${key}: ${attr.value}`);
    return color;
  }

  function paintOf(attrs: Attrs, base: Paint): Paint {
    const paint: Paint = { ...base };
    const fill = colorOf(attrs, 'fill');
    const stroke = colorOf(attrs, 'stroke');
    const color = colorOf(attrs, 'color');
    const border = choice(attrs, 'border', BORDERS);
    if (fill) paint.fill = fill;
    if (stroke) paint.stroke = stroke;
    if (color && color !== 'none') paint.color = color;
    if (border) paint.border = border;
    return paint;
  }

  /** 물려받은 조정값에 이 오브젝트의 속성을 덮어쓴다 */
  function styleOf(attrs: Attrs, inherited: Style, shape: boolean, extra: readonly string[] = []): Style {
    for (const key of Object.keys(attrs)) {
      if (!COMMON_ATTRS.has(key) && !extra.includes(key)) warn('unknown-attr', attrs[key]!.line, key);
    }
    const base = shape ? inherited.shapePadding : uniform(0);
    const paint = paintOf(attrs, shape ? inherited.shapePaint : {});
    const backdrop = paint.fill && paint.fill !== 'none' ? paint.fill : inherited.backdrop;
    return {
      ...(backdrop ? { backdrop } : {}),
      paint,
      shapePaint: inherited.shapePaint,
      divider: choice(attrs, 'divider', BORDERS) ?? inherited.divider,
      fontSize: Math.max(1, applied(attrs, 'font-size', inherited.fontSize)),
      bold: (choice(attrs, 'font-weight', WEIGHTS) ?? (inherited.bold ? 'bold' : 'normal')) === 'bold',
      gap: applied(attrs, 'gap', inherited.gap),
      align: choice(attrs, 'align', ALIGNS) ?? inherited.align,
      overflow: choice(attrs, 'overflow', OVERFLOWS) ?? inherited.overflow,
      padding: paddingOf(attrs, base) ?? base,
      shapePadding: inherited.shapePadding,
    };
  }

  // ── 오브젝트 하나 ──────────────────────────────────────

  /**
   * 오브젝트를 (0, 0) 에 놓은 결과를 만든다. 자리는 부르는 쪽이 옮겨 준다.
   * owned: 부르는 쪽이 이미 칸의 크기로 반영한 축. 그 축의 속성은 다시 적용하지 않는다.
   */
  function build(node: AstNode, request: SizeRequest, inherited: Style, owned?: Axis): PlacedNode {
    const def = registry.get(node.kind);
    if (!def) throw new Error(`등록되지 않은 종류: ${node.kind}`);
    const style = styleOf(node.attrs, inherited, def.shape);
    const req: SizeRequest = { ...request };
    const make = (): PlacedNode => produce(node, def, req, style);

    const width = owned === 'width' ? undefined : amountOf(node.attrs, 'width');
    const height = owned === 'height' ? undefined : amountOf(node.attrs, 'height');
    if (width && !width.delta) req.width = Math.min(width.value, req.maxWidth);
    if (height && !height.delta) req.height = height.value;
    if (!width?.delta && !height?.delta) return make();

    // 증감의 기준은 엔진이 이 오브젝트에 대해 계산한 값이다
    let placed = make();
    if (width?.delta) {
      const value = placed.box.width + width.value;
      if (value < 0) warn('negative-size', node.attrs['width']!.line, `width: ${node.attrs['width']!.value}`);
      req.width = Math.min(Math.max(0, value), req.maxWidth);
      placed = make();
    }
    if (height?.delta) {
      const value = placed.box.height + height.value;
      if (value < 0)
        warn('negative-size', node.attrs['height']!.line, `height: ${node.attrs['height']!.value}`);
      req.height = Math.max(0, value);
      placed = make();
    }
    return placed;
  }

  function produce(node: AstNode, def: KindDefinition, request: SizeRequest, style: Style): PlacedNode {
    const ctx: LayoutContext = { measurer, mode, defaults, style, warn };
    if (images) ctx.images = images;
    // 자식을 놓는 종류. 크기 재는 법도 가진 종류는 자식이 있을 때만 자식을 놓는다
    if (def.flow && (node.children.length > 0 || !def.measure)) {
      const inset = def.inset?.(node, request, ctx);
      const pad = inset
        ? {
            top: style.padding.top + inset.top,
            right: style.padding.right + inset.right,
            bottom: style.padding.bottom + inset.bottom,
            left: style.padding.left + inset.left,
          }
        : style.padding;
      const flowed = flow(
        node.children,
        def.flow,
        node.attrs,
        request,
        pad,
        style,
        def.shape,
        node.line,
        inset?.minWidth ?? 0,
      );
      const placed: PlacedNode = {
        node,
        box: { x: 0, y: 0, ...flowed.size },
        style,
        children: flowed.children,
      };
      if (flowed.dividers.length > 0) placed.dividers = flowed.dividers;
      if (inset?.lines) placed.lines = inset.lines;
      if (inset?.lineHeight !== undefined) placed.lineHeight = inset.lineHeight;
      return placed;
    }
    // 영역의 안쪽 여백은 여기서 뺀다. 종류는 내용의 크기만 잰다 (도형은 여백을 스스로 다룬다)
    const pad = def.shape ? uniform(0) : style.padding;
    const padW = pad.left + pad.right;
    const padH = pad.top + pad.bottom;
    const less = (value: number | undefined, by: number): number | undefined =>
      value === undefined ? undefined : Math.max(0, value - by);
    const inner: SizeRequest = {
      maxWidth: Math.max(0, request.maxWidth - padW),
      width: less(request.width, padW),
      height: less(request.height, padH),
      maxHeight: less(request.maxHeight, padH),
    };
    const measured = def.measure?.(node, padW + padH > 0 ? inner : request, ctx) ?? { width: 0, height: 0 };
    const placed: PlacedNode = {
      node,
      box: { x: 0, y: 0, width: measured.width + padW, height: measured.height + padH },
      style,
      children: [],
    };
    if (padW + padH > 0) {
      placed.content = { x: pad.left, y: pad.top, width: measured.width, height: measured.height };
    }
    if (measured.lines) placed.lines = measured.lines;
    if (measured.lineHeight !== undefined) placed.lineHeight = measured.lineHeight;
    if (measured.slot) placed.slot = true;
    return placed;
  }

  // ── 자식 놓기 ──────────────────────────────────────────

  /** 나누기에서 칸에 들어갈 자식에게 줄 조건 */
  function cellRequest(
    kid: AstNode,
    def: KindDefinition,
    dir: 'row' | 'column',
    cellWidth: number,
    cellHeight: number | undefined,
  ): SizeRequest {
    // 모양을 지키는 도형은 칸 안에서 내용 크기대로 가운데에 놓인다
    if (def.keepsShape) return { maxWidth: cellWidth, maxHeight: cellHeight };
    // 나누기에서는 도형도 영역도 칸의 폭을 채운다
    const req: SizeRequest = { maxWidth: cellWidth, width: cellWidth };
    if (cellHeight !== undefined) {
      // 높이가 정해진 칸: 도형과 자식을 놓는 영역은 채우고, 내용 영역(md, image)은 스스로 정한다
      const fills = def.shape || def.flow !== undefined || (dir === 'column' && kid.size !== undefined);
      if (fills) req.height = cellHeight;
      else req.maxHeight = cellHeight;
    }
    return req;
  }

  /**
   * 주축의 자리를 칸으로 나눈다. 크기를 적은 자식이 먼저 갖고 나머지가 똑같이 나눈다.
   * 증감 표기는 똑같이 나눈 몫에서 더하거나 빼고, 남은 자식들이 그 나머지를 나눈다 (syntax-spec 4절).
   */
  function divide(
    kids: AstNode[],
    defs: KindDefinition[],
    available: number,
    axis: Axis,
    line: number,
  ): number[] {
    const fixed: (number | undefined)[] = [];
    const deltas: (number | undefined)[] = [];
    kids.forEach((kid, i) => {
      const size = kid.size ? parseSize(kid.size) : undefined;
      if (size) {
        fixed[i] = size.percent ? (available * size.value) / 100 : size.value;
        return;
      }
      // 영역의 폭과 높이 속성은 칸의 크기다. 도형의 것은 도형 자신의 크기라 여기서 보지 않는다
      const amount = defs[i]!.shape ? undefined : amountOf(kid.attrs, axis);
      if (amount?.delta) deltas[i] = amount.value;
      else if (amount) fixed[i] = amount.value;
    });
    const fixedTotal = sum(fixed.map((v) => v ?? 0));
    if (fixedTotal > available + EPSILON) warn('sizes-exceed', line);
    const autoCount = kids.filter((_, i) => fixed[i] === undefined).length;
    const firstShare = autoCount > 0 ? Math.max(0, (available - fixedTotal) / autoCount) : 0;
    let adjustedTotal = 0;
    let adjustedCount = 0;
    kids.forEach((kid, i) => {
      if (deltas[i] === undefined) return;
      const value = firstShare + deltas[i]!;
      if (value < 0) warn('negative-size', kid.attrs[axis]!.line, `${axis}: ${kid.attrs[axis]!.value}`);
      fixed[i] = Math.max(0, value);
      adjustedTotal += fixed[i]!;
      adjustedCount += 1;
    });
    const rest = autoCount - adjustedCount;
    const share = rest > 0 ? Math.max(0, (available - fixedTotal - adjustedTotal) / rest) : 0;
    return kids.map((_, i) => fixed[i] ?? share);
  }

  function flow(
    kids: AstNode[],
    dir: 'row' | 'column',
    attrs: Attrs,
    request: SizeRequest,
    pad: Insets,
    style: Style,
    hug: boolean,
    line: number,
    minWidth = 0,
  ): { size: Size; children: PlacedNode[]; dividers: Segment[] } {
    const gap = style.gap;
    const padW = pad.left + pad.right;
    const padH = pad.top + pad.bottom;
    const outerWidth = request.width ?? request.maxWidth;
    const innerWidth = Math.max(0, outerWidth - padW);
    const innerHeight = request.height === undefined ? undefined : Math.max(0, request.height - padH);
    const count = kids.length;
    const gaps = gap * Math.max(0, count - 1);
    const defs = kids.map((kid) => {
      const def = registry.get(kid.kind);
      if (!def) throw new Error(`등록되지 않은 종류: ${kid.kind}`);
      return def;
    });
    const arrange =
      choice(attrs, 'arrange', ARRANGES) ??
      // 경계선을 긋는 자리는 칸을 나눈 것으로 본다
      (style.divider === 'none' && kids.every((kid, i) => defs[i]!.shape && !kid.size) ? 'pack' : 'split');

    const children: PlacedNode[] = [];
    const dividers: Segment[] = [];
    let contentWidth = innerWidth;
    let contentHeight = 0;

    if (count === 0) {
      contentWidth = hug ? Math.min(innerWidth, minWidth) : innerWidth;
    } else if (arrange === 'pack' && dir === 'row') {
      const makeAll = (maxWidth: number): PlacedNode[] =>
        kids.map((kid) => build(kid, { maxWidth, maxHeight: innerHeight }, style));
      let items = makeAll(innerWidth);
      let total = sum(items.map((item) => item.box.width)) + gaps;
      if (total > innerWidth + EPSILON) {
        // 내용 크기대로는 들어가지 않는다. 똑같이 나눈 폭 안에서 다시 잰다
        items = makeAll(Math.max(0, (innerWidth - gaps) / count));
        total = sum(items.map((item) => item.box.width)) + gaps;
      }
      contentWidth =
        hug && request.width === undefined ? Math.min(innerWidth, Math.max(total, minWidth)) : innerWidth;
      contentHeight = Math.max(innerHeight ?? 0, ...items.map((item) => item.box.height));
      let x = pad.left + Math.max(0, (contentWidth - total) / 2);
      for (const item of items) {
        shift(item, x, pad.top + (contentHeight - item.box.height) / 2);
        x += item.box.width + gap;
        children.push(item);
      }
    } else if (arrange === 'pack') {
      const items = kids.map((kid) => build(kid, { maxWidth: innerWidth }, style));
      const total = sum(items.map((item) => item.box.height)) + gaps;
      const widest = Math.max(...items.map((item) => item.box.width));
      contentWidth =
        hug && request.width === undefined ? Math.min(innerWidth, Math.max(widest, minWidth)) : innerWidth;
      contentHeight = Math.max(innerHeight ?? 0, total);
      let y = pad.top + (contentHeight - total) / 2;
      for (const item of items) {
        shift(item, pad.left + (contentWidth - item.box.width) / 2, y);
        y += item.box.height + gap;
        children.push(item);
      }
    } else if (dir === 'row') {
      const widths = divide(kids, defs, Math.max(0, innerWidth - gaps), 'width', line);
      const owned = (i: number): Axis | undefined => (defs[i]!.shape ? undefined : 'width');
      const items = kids.map((kid, i) =>
        build(kid, cellRequest(kid, defs[i]!, dir, widths[i]!, innerHeight), style, owned(i)),
      );
      contentHeight = Math.max(innerHeight ?? 0, ...items.map((item) => item.box.height));
      // 같은 줄의 도형들은 가장 높은 칸에 높이를 맞춘다. 높이를 직접 적은 도형은 그대로 둔다
      items.forEach((item, i) => {
        const kid = kids[i]!;
        if (defs[i]!.keepsShape) return;
        if (!defs[i]!.shape || kid.attrs['height'] || item.box.height >= contentHeight - EPSILON) return;
        items[i] = build(kid, cellRequest(kid, defs[i]!, dir, widths[i]!, contentHeight), style, owned(i));
      });
      let x = pad.left;
      items.forEach((first, i) => {
        let item = first;
        const def = defs[i]!;
        // 자식을 놓는 영역은 칸의 높이를 채운다
        if (def.flow && !def.shape && item.box.height < contentHeight - EPSILON) {
          // 늘어난 높이로 다시 배치한다. 높이만 늘리면 안의 자식들이 위에 몰려 아래에 빈 띠가 남는다
          item = items[i] = build(
            kids[i]!,
            cellRequest(kids[i]!, def, dir, widths[i]!, contentHeight),
            style,
            owned(i),
          );
          item.box.height = Math.max(item.box.height, contentHeight);
        }
        shift(item, x + (widths[i]! - item.box.width) / 2, pad.top + (contentHeight - item.box.height) / 2);
        item.frame = { x, y: pad.top, width: widths[i]!, height: contentHeight };
        if (i > 0) {
          const at = x - gap / 2;
          dividers.push({ x1: at, y1: pad.top, x2: at, y2: pad.top + contentHeight });
        }
        x += widths[i]! + gap;
        children.push(item);
      });
    } else {
      // 높이가 정해진 자리에서만 높이를 비율로 나눌 수 있다 (syntax-spec 7절)
      let heights: (number | undefined)[];
      if (innerHeight !== undefined) {
        heights = divide(kids, defs, Math.max(0, innerHeight - gaps), 'height', line);
      } else {
        heights = kids.map((kid) => {
          const size = kid.size ? parseSize(kid.size) : undefined;
          if (size?.percent) warn('height-ratio-without-ratio', kid.line);
          return size && !size.percent ? size.value : undefined;
        });
      }
      let y = pad.top;
      kids.forEach((kid, i) => {
        const def = defs[i]!;
        const owned = innerHeight !== undefined && !def.shape ? 'height' : undefined;
        const item = build(kid, cellRequest(kid, def, dir, innerWidth, heights[i]), style, owned);
        const cellHeight = Math.max(heights[i] ?? 0, item.box.height);
        shift(item, pad.left + (innerWidth - item.box.width) / 2, y + (cellHeight - item.box.height) / 2);
        item.frame = { x: pad.left, y, width: innerWidth, height: cellHeight };
        if (i > 0)
          dividers.push({ x1: pad.left, y1: y - gap / 2, x2: pad.left + innerWidth, y2: y - gap / 2 });
        y += cellHeight + gap;
        children.push(item);
      });
      contentHeight = y - gap - pad.top;
    }

    const width = request.width ?? (hug ? Math.min(request.maxWidth, contentWidth + padW) : outerWidth);
    const height = Math.max(request.height ?? 0, contentHeight + padH);
    return { size: { width, height }, children, dividers: style.divider === 'none' ? [] : dividers };
  }

  // ── 블록 ───────────────────────────────────────────────

  const shapePadding = paddingOf(block.attrs, uniform(defaults.padding)) ?? uniform(defaults.padding);
  const rootStyle = styleOf(
    block.attrs,
    {
      fontSize: defaults.fontSize,
      bold: false,
      gap: defaults.gap,
      align: 'center',
      overflow: 'clip',
      divider: 'none',
      padding: uniform(0),
      shapePadding,
      paint: {},
      shapePaint: {},
    },
    false,
    BLOCK_ATTRS,
  );
  rootStyle.shapePadding = shapePadding;
  // 블록에 적은 색은 도형들의 기본이 된다
  rootStyle.shapePaint = rootStyle.paint;
  rootStyle.paint = {};

  // ratio 가 있으면 높이가 정해진 화면이다
  let fixedHeight: number | undefined;
  const ratio = block.attrs['ratio'];
  if (ratio) {
    const heightPerWidth = parseRatio(ratio.value);
    if (heightPerWidth === undefined) warn('bad-ratio', ratio.line, ratio.value);
    else fixedHeight = defaults.baseWidth * heightPerWidth;
  }

  // 제목은 블록 위쪽 가운데에 둔다
  const margin = uniform(defaults.margin);
  let title: PlacedTitle | undefined;
  const titleText = block.attrs['title']?.value ?? '';
  if (titleText !== '') {
    const fontSize = rootStyle.fontSize + defaults.titleFontDelta;
    const wrapped = wrapText(
      titleText,
      defaults.baseWidth - defaults.margin * 2,
      { fontSize, bold: true },
      measurer,
    );
    title = {
      lines: wrapped.lines,
      lineHeight: wrapped.lineHeight,
      fontSize,
      x: defaults.baseWidth / 2,
      y: defaults.margin,
    };
    margin.top += wrapped.lines.length * wrapped.lineHeight + rootStyle.gap / 2;
  }

  // 블록 맨 위에 나열한 오브젝트는 위에서 아래로 놓는다 (syntax-spec 6절)
  const firstLine = block.roots[0]?.line ?? 1;
  const flowed = flow(
    block.roots,
    'column',
    block.attrs,
    { maxWidth: defaults.baseWidth, width: defaults.baseWidth, height: fixedHeight },
    margin,
    rootStyle,
    false,
    firstLine,
  );
  if (ratio && fixedHeight !== undefined && flowed.size.height > fixedHeight + EPSILON) {
    warn('ratio-broken', ratio.line);
  }

  const backgroundColor = colorOf(block.attrs, 'background');
  const background = backgroundColor === 'none' ? undefined : backgroundColor;

  const slots: SlotPlacement[] = [];
  const collect = (placed: PlacedNode): void => {
    const kind = registry.get(placed.node.kind)?.slot;
    if (placed.slot && kind && placed.node.slotId) {
      const slot: SlotPlacement = {
        slotId: placed.node.slotId,
        kind,
        clip: placed.style.overflow !== 'grow',
        source: placed.node.body ?? placed.node.text,
        ...(placed.content ?? placed.box),
      };
      const paint = placed.style.paint;
      if (paint.color) slot.color = paint.color;
      else if (placed.style.backdrop) slot.color = readableOn(placed.style.backdrop);
      else if (background) slot.color = readableOn(background);
      slots.push(slot);
    }
    placed.children.forEach(collect);
  };
  flowed.children.forEach(collect);

  const result: LaidOutBlock = { id: block.id, size: flowed.size, roots: flowed.children, slots, warnings };
  if (title) result.title = title;
  if (background) result.background = background;
  return result;
}
