/**
 * 3 측정과 배치. 측정기에 크기를 물어 가며 모든 오브젝트의 위치와 크기를 계산한다 (ADR-003, ADR-007).
 * 종류마다 다른 것은 종류 정의의 선언(도형인가 영역인가, 자식을 놓는 방향, 크기 재는 법)으로만 안다.
 *
 * 자식을 놓는 방식은 둘이다 (ADR-016).
 *   나누기: 자리를 칸으로 나누고 자식을 칸에 넣는다.
 *   모으기: 자식을 내용 크기대로 나열해 가운데에 둔다. 자식이 모두 도형이고 @크기가 없을 때의 기본이다.
 */
import { parseAmount, parseAmounts, parseColor, parseRatio, parseSize, type Amount } from '../attrs';
import {
  objectAttributes,
  type ImageTable,
  type KindDefinition,
  type KindRegistry,
  type LayoutContext,
} from '../kinds/registry';
import type { Measurer } from '../measurer';
import type {
  AstNode,
  LayoutNode,
  Box,
  Insets,
  LaidOutBlock,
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
import {
  ALIGNS,
  ARRANGES,
  BLOCK_ATTRS,
  BORDERS,
  COLOR_VALUES,
  COMMON_ATTRS,
  OVERFLOWS,
  WEIGHTS,
  COLORS,
  type Defaults,
  type MessageCode,
} from '../tables';
import { wrapText } from '../text';
import { closest } from '../suggest';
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

/** 배치가 끝나 모든 좌표가 확정된 뒤에만 가이드 영역을 추출한다. */
export function describeLayout(
  laid: LaidOutBlock,
  registry: KindRegistry,
  definition?: string,
): LayoutNode[] {
  function describe(placed: PlacedNode): LayoutNode {
    const { node, box, style, children } = placed;
    const def = registry.get(node.kind)!;
    const frame = placed.frame ?? box;
    const { x, y, width, height } = box;
    const { padding, gap } = style;
    const { top, bottom, left, right } = padding;
    const innerHeight = Math.max(0, height - top - bottom);
    const innerWidth = Math.max(0, width - left - right);
    const paddingBoxes: Box[] = [];
    const gapBoxes: Box[] = [];
    if (top) paddingBoxes.push({ x, y, width, height: top });
    if (bottom) paddingBoxes.push({ x, y: y + height - bottom, width, height: bottom });
    if (left) paddingBoxes.push({ x, y: y + top, width: left, height: innerHeight });
    if (right) paddingBoxes.push({ x: x + width - right, y: y + top, width: right, height: innerHeight });
    if (gap && def.flow) {
      for (const child of children.slice(1)) {
        const b = child.frame ?? child.box;
        gapBoxes.push(
          def.flow === 'row'
            ? { x: b.x - gap, y: y + top, width: gap, height: innerHeight }
            : { x: x + left, y: b.y - gap, width: innerWidth, height: gap },
        );
      }
    }
    return {
      kind: node.kind,
      ...(node.name || node.localName ? { name: node.name ?? node.localName } : {}),
      ...(node.definitions ? { definitions: node.definitions } : {}),
      ...(!def.shape && def.flow ? { flow: def.flow } : {}),
      box,
      frame,
      padding,
      gap,
      paddingBoxes,
      gapBoxes,
      source: node.origin ?? { blockId: laid.id, line: node.line },
      uses: node.uses ?? [],
      children: children.map(describe),
    };
  }
  return laid.roots.map((placed) => {
    const root = describe(placed);
    if (definition) root.definitions = [definition, ...(root.definitions ?? [])];
    return root;
  });
}

export function layout(block: ParsedBlock, options: LayoutOptions): LaidOutBlock {
  const { registry, mode, defaults, images } = options;
  // 자동 크기를 재는 동안에만 같은 질문의 답을 보관한다. 좌표가 바뀌는 PlacedNode는 공유하지 않는다.
  let measurer = options.measurer;
  const textSizes = new Map<string, ReturnType<Measurer['measureText']>>();
  const slotSizes = new Map<string, ReturnType<Measurer['measureSlot']>>();
  function cacheMeasurements(): void {
    if (measurer !== options.measurer) return;
    measurer = {
      measureText(text, style) {
        const key = style.fontSize + (style.bold ? 'b' : 'n') + text;
        const prior = textSizes.get(key);
        if (prior) return prior;
        const size = options.measurer.measureText(text, style);
        if (text.length <= 1024) textSizes.set(key, size);
        return size;
      },
      measureSlot(id, width) {
        const key = width + ':' + id;
        const prior = slotSizes.get(key);
        if (prior) return prior;
        const size = options.measurer.measureSlot(id, width);
        slotSizes.set(key, size);
        return size;
      },
    };
  }
  const warnings: Warning[] = [];
  let probing = false;
  const warn = (code: MessageCode, line: number, arg?: string, suggestion?: string): void => {
    if (!probing) pushUnique(warnings, makeWarning(code, line, arg, 'recoverable', suggestion));
  };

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
    warn('bad-value', attr.line, `${key}: ${attr.value}`, closest(attr.value, allowed));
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
    if (!color) warn('bad-value', attr.line, `${key}: ${attr.value}`, closest(attr.value, COLOR_VALUES));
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
  function styleOf(attrs: Attrs, inherited: Style, shape: boolean, source?: KindDefinition): Style {
    for (const key of Object.keys(attrs)) {
      if (COMMON_ATTRS.has(key) || (!source && BLOCK_ATTRS.includes(key))) continue;
      const extra = source ? objectAttributes(source) : BLOCK_ATTRS;
      warn('unknown-attr', attrs[key]!.line, key, closest(key, [...COMMON_ATTRS, ...extra]));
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

  interface CellRequest extends SizeRequest {
    /** 세로 칸에 @숫자로 적은 높이. 가로 칸의 @숫자는 폭이다. */
    explicitHeight?: boolean;
  }

  interface HeightMeasurement {
    height: number;
    beforeDelta?: number;
  }

  /**
   * 오브젝트를 (0, 0) 에 놓은 결과를 만든다. 자리는 부르는 쪽이 옮겨 준다.
   * owned: 부르는 쪽이 이미 칸의 크기로 반영한 축. 그 축의 속성은 다시 적용하지 않는다.
   */
  function build(
    node: AstNode,
    request: CellRequest,
    inherited: Style,
    owned?: Axis,
    measurement?: HeightMeasurement,
  ): PlacedNode {
    const def = registry.get(node.kind);
    if (!def) throw new Error(`등록되지 않은 종류: ${node.kind}`);
    const style = styleOf(
      node.attrs,
      inherited,
      def.shape,
      node.sourceKind ? registry.get(node.sourceKind) : def,
    );
    // 자동 칸의 제한은 그 안에 중첩된 도형까지 전달한다.
    if (owned === 'width' && node.size === 'auto')
      style.autoWidth = widthsByNode.get(node) === undefined ? 'shared' : 'natural';
    else if (inherited.autoWidth) style.autoWidth = inherited.autoWidth;
    // 높이를 직접 정한 묶음 안에서는 그 높이를 기준으로 다시 나눈다.
    const fixedHeight =
      request.explicitHeight ||
      (inherited.autoHeight && def.flow && amountOf(node.attrs, 'height')?.delta === false);
    if (owned === 'height' && node.size === 'auto') style.autoHeight = 'fit';
    else if (inherited.autoHeight) style.autoHeight = fixedHeight ? 'fixed' : inherited.autoHeight;
    const req: CellRequest = { ...request };
    const make = (): PlacedNode => produce(node, def, req, style);

    // 고유 폭이 없는 자식을 담은 도형은 나눈 몫을 받은 뒤에야 증감의 기준이 생긴다.
    const sharedWidth =
      def.shape && node.size === 'auto' && widthsByNode.has(node) && widthsByNode.get(node) === undefined;
    const width = owned === 'width' && !sharedWidth ? undefined : amountOf(node.attrs, 'width');
    const height = owned === 'height' ? undefined : amountOf(node.attrs, 'height');
    // 자동 폭을 잴 때 반영한 자식의 증감은 줄어든 칸에서 다시 빼지 않는다.
    const measuredWidth =
      inherited.autoWidth === 'natural' && width?.delta ? widthsByNode.get(node) : undefined;
    if (measuredWidth !== undefined)
      req.width = Math.min(applied(node.attrs, 'width', measuredWidth), req.maxWidth);
    else if (width && !width.delta) req.width = Math.min(width.value, req.maxWidth);
    if (height && !height.delta) req.height = height.value;
    if (!width?.delta && !height?.delta) return make();

    // 자동 행의 가로 칸은 높이를 맞추기 전의 내용에서 증감한다. 이미 배정한 높이는 상한이다.
    const heightLimit = height?.delta && sizesFromContent(style) ? (req.height ?? req.maxHeight) : undefined;
    if (heightLimit !== undefined) {
      req.height = undefined;
      req.maxHeight = undefined;
    }
    // 증감의 기준은 엔진이 이 오브젝트에 대해 계산한 값이다
    let placed = make();
    if (width?.delta && measuredWidth === undefined) {
      const value = placed.box.width + width.value;
      if (value < 0) warn('negative-size', node.attrs['width']!.line, `width: ${node.attrs['width']!.value}`);
      req.width = Math.min(Math.max(0, value), req.maxWidth);
      placed = make();
    }
    if (height?.delta) {
      if (measurement) measurement.beforeDelta = placed.box.height;
      req.height = applied(node.attrs, 'height', placed.box.height);
      if (heightLimit !== undefined && style.overflow !== 'grow')
        req.height = Math.min(req.height, heightLimit);
      placed = make();
    }
    return placed;
  }

  function produce(node: AstNode, def: KindDefinition, request: CellRequest, style: Style): PlacedNode {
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
    // 자동으로 줄인 도형에만 한 줄을 확보한다. 직접 적은 절대 높이는 그대로 둔다.
    if (style.autoHeight && !request.explicitHeight && def.shape && measured.lines?.some(Boolean)) {
      const height = amountOf(node.attrs, 'height');
      if (!height || height.delta) placed.box.height = Math.max(placed.box.height, measured.lineHeight ?? 0);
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
  ): CellRequest {
    const req: CellRequest = { maxWidth: cellWidth };
    if (dir === 'column' && cellHeight !== undefined && kid.size && parseSize(kid.size)?.percent === false)
      req.explicitHeight = true;
    // 모양을 지키는 도형은 칸 안에서 내용 크기대로 가운데에 놓인다
    if (def.keepsShape) {
      req.maxHeight = cellHeight;
      if (dir === 'row' && kid.size === 'auto' && kid.attrs['width']) req.width = cellWidth;
      return req;
    }
    // 나누기에서는 도형도 영역도 칸의 폭을 채운다
    req.width = cellWidth;
    if (cellHeight !== undefined) {
      // 높이가 정해진 칸: 도형과 자식을 놓는 영역은 채우고, 내용 영역(md, image)은 스스로 정한다
      const fills = def.shape || def.flow !== undefined || (dir === 'column' && kid.size !== undefined);
      if (fills) req.height = cellHeight;
      else req.maxHeight = cellHeight;
    }
    return req;
  }

  function arrangement(attrs: Attrs, style: Style, kids: AstNode[]) {
    return (
      choice(attrs, 'arrange', ARRANGES) ??
      (style.divider === 'none' && kids.every((kid) => registry.get(kid.kind)?.shape && !kid.size)
        ? 'pack'
        : 'split')
    );
  }

  const widthsByNode = new Map<AstNode, number | undefined>();
  const heightsByNode = new Map<AstNode, Map<number, HeightMeasurement>>();

  // 내용 폭을 구할 때는 줄을 접지 않는다. 자식의 방향과 제목, 여백을 합산한다.
  function naturalWidth(node: AstNode, inherited: Style): number | undefined {
    const width = amountOf(node.attrs, 'width');
    if (width && !width.delta) return width.value;
    // 증감을 적용하기 전의 폭만 기억한다. 실제 칸을 나눌 때 값 오류도 함께 알린다.
    if (!widthsByNode.has(node)) {
      const previous = probing;
      probing = true;
      try {
        widthsByNode.set(node, measureWidth(node, inherited));
      } finally {
        probing = previous;
      }
    }
    const base = widthsByNode.get(node);
    return base === undefined || !width ? base : applied(node.attrs, 'width', base);
  }

  function measureWidth(node: AstNode, inherited: Style): number | undefined {
    const def = registry.get(node.kind)!;
    if (def.slot) return undefined;
    const request = { maxWidth: Infinity };
    if (!def.flow || (!node.children.length && def.measure))
      return build(node, request, inherited, 'width').box.width;
    const style = styleOf(node.attrs, inherited, def.shape, def);
    const inset = def.inset?.(node, request, { measurer, mode, defaults, style, warn, images });
    const horizontal = def.flow === 'row';
    const arrange = arrangement(node.attrs, style, node.children);
    let content = 0;
    let flexible = 0,
      widest = 0,
      fraction = 0,
      minimum = 0;
    for (const child of node.children) {
      const size = horizontal && arrange !== 'pack' && child.size ? parseSize(child.size) : undefined;
      const needed = size && !size.percent ? size.value : naturalWidth(child, style);
      if (needed === undefined) return undefined;
      if (!horizontal) content = Math.max(content, needed);
      else if (size?.percent) {
        fraction += size.value / 100;
        if (size.value > 0) minimum = Math.max(minimum, (needed * 100) / size.value);
      } else if (
        arrange !== 'pack' &&
        !child.size &&
        (!child.attrs['width'] || registry.get(child.kind)?.shape)
      ) {
        flexible++;
        widest = Math.max(widest, needed);
      } else content += needed;
    }
    if (horizontal) {
      content += flexible * widest;
      content = Math.max(minimum, fraction < 1 ? content / (1 - fraction) : content);
      content += style.gap * Math.max(0, node.children.length - 1);
    }
    return (
      Math.max(content, inset?.minWidth ?? 0) +
      style.padding.left +
      style.padding.right +
      (inset?.left ?? 0) +
      (inset?.right ?? 0)
    );
  }

  function naturalSize(
    node: AstNode,
    def: KindDefinition,
    axis: Axis,
    width: number,
    style: Style,
  ): number | undefined {
    cacheMeasurements();
    if (axis === 'width') return naturalWidth(node, style);
    const previous = probing;
    probing = true;
    try {
      let heights = heightsByNode.get(node);
      if (!heights) heightsByNode.set(node, (heights = new Map()));
      const cached = heights.get(width);
      if (cached) return cached.height;
      // 고정 묶음은 지정 높이로 실제 나눠 봐야 한 줄씩 확보한 뒤의 높이를 알 수 있다.
      const size = node.size ? parseSize(node.size) : undefined;
      const fixed = size && !size.percent ? size.value : undefined;
      if (fixed !== undefined && !node.children.length) return fixed;
      const req = cellRequest(node, def, 'column', width, fixed);
      // 자동 행은 도형과 영역 모두 높이 속성까지 적용한 결과를 잰다.
      const measurement: HeightMeasurement = { height: 0 };
      measurement.height = build(
        node,
        req,
        { ...style, autoHeight: 'natural' },
        fixed !== undefined && !def.shape ? 'height' : undefined,
        measurement,
      ).box.height;
      heights.set(width, measurement);
      return measurement.height;
    } finally {
      probing = previous;
    }
  }

  function sizesFromContent(style: Style): boolean {
    return style.autoHeight === 'natural' || style.autoHeight === 'fit';
  }

  function usesContentHeight(kid: AstNode): boolean {
    return kid.size === 'auto' || (!kid.size && !!amountOf(kid.attrs, 'height')?.delta);
  }

  /** 비율 칸의 내용과 나머지 칸이 모두 들어가는 최소 높이. 여백과 간격은 flow가 더한다. */
  function proportionalHeight(
    kids: AstNode[],
    defs: KindDefinition[],
    innerWidth: number,
    style: Style,
  ): number {
    let fraction = 0,
      minimum = 0,
      fixed = 0,
      flexible = 0,
      tallest = 0;
    kids.forEach((kid, i) => {
      const size = kid.size ? parseSize(kid.size) : undefined;
      const needed = naturalSize(kid, defs[i]!, 'height', innerWidth, style)!;
      if (size?.percent) {
        fraction += size.value / 100;
        if (size.value > 0) minimum = Math.max(minimum, (needed * 100) / size.value);
      } else if (size || usesContentHeight(kid) || (!defs[i]!.shape && amountOf(kid.attrs, 'height'))) {
        fixed += needed;
      } else {
        flexible++;
        tallest = Math.max(tallest, needed);
      }
    });
    const rest = fixed + flexible * tallest;
    return Math.max(minimum, fraction < 1 ? rest / (1 - fraction) : rest);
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
    style: Style,
    innerWidth: number,
    minimumHeights?: number[],
  ): number[] {
    const fixed: (number | undefined)[] = [];
    const autos: { index: number; size: number; grow: boolean }[] = [];
    const deltas: (number | undefined)[] = [];
    const measuredWidths = new Map<number, number>();
    kids.forEach((kid, i) => {
      // 자동 행 안에서는 비율을 역산할 때와 마찬가지로 내용 높이에 증감을 적용한다.
      const byContent =
        axis === 'height' && sizesFromContent(style) ? usesContentHeight(kid) : kid.size === 'auto';
      if (byContent) {
        const needed = naturalSize(kid, defs[i]!, axis, innerWidth, style);
        if (needed !== undefined) {
          autos.push({
            index: i,
            size: needed,
            grow: axis === 'height' && (kid.attrs['overflow']?.value ?? style.overflow) === 'grow',
          });
          return;
        }
        // 고유 폭이 없으면 크기를 생략한 형제와 남은 폭을 나눈다.
      }
      const size = kid.size ? parseSize(kid.size) : undefined;
      if (size) {
        fixed[i] = size.percent ? (available * size.value) / 100 : size.value;
        return;
      }
      // 영역의 폭과 높이 속성은 칸의 크기다. 도형의 것은 도형 자신의 크기라 여기서 보지 않는다
      const amount = defs[i]!.shape ? undefined : amountOf(kid.attrs, axis);
      const base = axis === 'width' && style.autoWidth === 'natural' ? widthsByNode.get(kid) : undefined;
      if (amount?.delta && base !== undefined) measuredWidths.set(i, applied(kid.attrs, axis, base));
      else if (amount?.delta) deltas[i] = amount.value;
      else if (amount) fixed[i] = amount.value;
    });
    let fixedTotal = sum(fixed.map((v) => v ?? 0));
    if (fixedTotal > available + EPSILON) warn('sizes-exceed', line);
    if (axis === 'height' && sizesFromContent(style)) {
      // 나머지를 나눌 때는 늘어난 높이까지 뺀다. 실제 배치에는 원래 높이를 넘겨 해당 줄에 경고한다.
      fixed.forEach((height, i) => {
        const kid = kids[i]!;
        if (height === undefined || !kid.children.length || (kid.size && parseSize(kid.size)?.percent))
          return;
        const needed = naturalSize(kid, defs[i]!, 'height', innerWidth, style)!;
        fixedTotal += Math.max(0, needed - height);
      });
    }
    if (autos.length) {
      const grow = sum(autos.map((a) => (a.grow ? a.size : 0)));
      const needed = sum(autos.map((a) => (a.grow ? 0 : a.size)));
      const space = Math.max(0, available - fixedTotal - grow);
      const factor = needed > space + EPSILON ? space / needed : 1;
      if (factor < 1) warn('auto-shrunk', line, axis);
      for (const item of autos) {
        const size = item.size * (item.grow ? 1 : factor);
        fixed[item.index] = size;
        fixedTotal += size;
      }
    }
    if (measuredWidths.size) {
      // 부모가 줄면 안쪽 증감 영역도 형제와 폭을 나눈다. 크기를 생략한 칸들에
      // 가장 넓은 내용 폭까지 같은 몫을 남기고, 증감 영역은 좁은 것부터 배정한다.
      let widest = 0,
        count = 0;
      kids.forEach((kid, i) => {
        if (fixed[i] !== undefined || measuredWidths.has(i)) return;
        widest = Math.max(widest, naturalWidth(kid, style) ?? 0);
        count++;
      });
      let space = Math.max(0, available - fixedTotal);
      let left = measuredWidths.size;
      space -= count * Math.min(widest, space / (count + left));
      for (const [i, needed] of [...measuredWidths].sort((a, b) => a[1] - b[1])) {
        const size = Math.min(needed, space / left);
        fixed[i] = size;
        fixedTotal += size;
        space -= size;
        left--;
      }
    }
    const shareCount = kids.filter((_, i) => fixed[i] === undefined).length;
    const firstShare = shareCount > 0 ? Math.max(0, (available - fixedTotal) / shareCount) : 0;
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
    // 고유 폭이 없어 나눈 몫에 증감한 자동 칸도 고정 칸을 밀어내지 않는다.
    if (axis === 'width' && fixedTotal + adjustedTotal > available + EPSILON) {
      const shared = kids.flatMap((kid, i) =>
        (style.autoWidth || kid.size === 'auto') && deltas[i] !== undefined ? [i] : [],
      );
      const needed = sum(shared.map((i) => fixed[i]!));
      if (needed > 0) {
        const space = Math.max(0, available - fixedTotal - (adjustedTotal - needed));
        for (const i of shared) fixed[i] = fixed[i]! * (space / needed);
        adjustedTotal += space - needed;
        warn('auto-shrunk', line, axis);
      }
    }
    let rest = shareCount - adjustedCount;
    let space = Math.max(0, available - fixedTotal - adjustedTotal);
    if (minimumHeights) {
      // 이웃 열에 맞춰 늘어난 높이는 균등 분할한다. 긴 글자가 잘리는 칸부터 필요한 높이를 남긴다.
      const flexible = kids.map((_, i) => i).filter((i) => fixed[i] === undefined);
      for (const i of flexible.sort((a, b) => minimumHeights[b]! - minimumHeights[a]!)) {
        const minimum = minimumHeights[i]!;
        if (minimum <= space / rest) break;
        fixed[i] = minimum;
        space -= minimum;
        rest--;
      }
    }
    const share = rest > 0 ? space / rest : 0;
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
    const arrange = arrangement(attrs, style, kids);

    const children: PlacedNode[] = [];
    const dividers: Segment[] = [];
    let contentWidth = innerWidth;
    let contentHeight = 0;

    if (count === 0) {
      contentWidth = hug ? Math.min(innerWidth, minWidth) : innerWidth;
    } else if (arrange === 'pack' && dir === 'row') {
      const makeAll = (maxWidth: number): PlacedNode[] =>
        kids.map((kid) => {
          const item = build(kid, { maxWidth, maxHeight: innerHeight }, style);
          // 중첩 배치는 상한만으로 줄지 않는다. 넘친 묶음만 다시 배치한다.
          if (
            style.autoHeight === 'fit' &&
            innerHeight !== undefined &&
            item.children.length &&
            !kid.attrs['height'] &&
            item.box.height > innerHeight + EPSILON
          )
            return build(kid, { maxWidth, height: innerHeight }, style);
          return item;
        });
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
      let items = kids.map((kid) => build(kid, { maxWidth: innerWidth }, style));
      let total = sum(items.map((item) => item.box.height)) + gaps;
      if (style.autoHeight === 'fit' && innerHeight !== undefined && total > innerHeight + EPSILON) {
        // 명시한 높이는 남기고 나머지 도형만 원래 높이에 비례해 줄인다.
        const fixed = sum(items.map((item) => (item.node.attrs['height'] ? item.box.height : 0)));
        const space = Math.max(0, innerHeight - gaps - fixed);
        const flexible = total - gaps - fixed;
        const factor = flexible > 0 ? space / flexible : 0;
        items = items.map((item, i) => {
          if (item.node.attrs['height']) return item;
          // 남은 공간이 거의 없어도 이웃한 두 글자 줄을 겹쳐 그리지 않는다.
          const minimum = item.lines?.some(Boolean) ? (item.lineHeight ?? 0) : 0;
          const height = Math.max(minimum, item.box.height * factor);
          const limit = defs[i]!.keepsShape ? { maxHeight: height } : { height };
          return build(item.node, { maxWidth: innerWidth, ...limit }, style);
        });
        total = sum(items.map((item) => item.box.height)) + gaps;
      }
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
      const widths = divide(kids, defs, Math.max(0, innerWidth - gaps), 'width', line, style, innerWidth);
      // 고유 폭이 있는 자동 칸은 도형의 width 증감까지 이미 반영했다.
      const owned = (i: number): Axis | undefined =>
        !defs[i]!.shape || kids[i]!.size === 'auto' ? 'width' : undefined;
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
        const adjusted = sizesFromContent(style) && amountOf(item.node.attrs, 'height')?.delta;
        if (def.flow && !def.shape && !adjusted && item.box.height < contentHeight - EPSILON) {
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
      let minimumHeights: number[] | undefined;
      let available = innerHeight === undefined ? undefined : Math.max(0, innerHeight - gaps);
      if (sizesFromContent(style)) {
        const hasRatio = kids.some((kid) => kid.size && parseSize(kid.size)?.percent);
        if (hasRatio && available === undefined) {
          // 남는 몫을 받을 자식이 없어도 역산한 높이가 비율의 기준이다.
          available = proportionalHeight(kids, defs, innerWidth, style);
          contentHeight = available + gaps;
        } else if (!hasRatio && available !== undefined) {
          // 직접 증감한 행은 원래 배치를 보존하고, 이웃 열에 맞춘 행은 남는 높이를 나눈다.
          const needed = kids.map((kid, i) => naturalSize(kid, defs[i]!, 'height', innerWidth, style)!);
          const total = sum(needed);
          if (total <= available + EPSILON) {
            if (total >= available - EPSILON || amountOf(attrs, 'height')?.delta) available = undefined;
            else minimumHeights = needed;
          }
        }
      }
      if (available !== undefined) {
        heights = divide(kids, defs, available, 'height', line, style, innerWidth, minimumHeights);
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
        // 자연 높이가 들어가면 높이를 강제하지 않는다. 중첩된 행의 서로 다른 높이를 유지한다.
        const height = heights[i];
        const measured = heightsByNode.get(kid)?.get(innerWidth);
        const adjusted = sizesFromContent(style) && measured?.beforeDelta !== undefined;
        const useNatural =
          (kid.size === 'auto' || (adjusted && !kid.size)) &&
          height !== undefined &&
          height === measured?.height;
        const owned =
          available !== undefined && !useNatural && (!def.shape || kid.size === 'auto' || adjusted)
            ? 'height'
            : undefined;
        // 측정 중에는 경고를 남기지 않으므로 배정 높이를 쓸 때도 속성 오류를 알린다.
        if (owned && measured) applied(kid.attrs, 'height', measured.beforeDelta ?? 0);
        const item = build(
          kid,
          cellRequest(kid, def, dir, innerWidth, useNatural ? undefined : height),
          useNatural ? { ...style, autoHeight: 'natural' } : style,
          owned,
        );
        const cellHeight = Math.max(heights[i] ?? 0, item.box.height);
        shift(item, pad.left + (innerWidth - item.box.width) / 2, y + (cellHeight - item.box.height) / 2);
        item.frame = { x: pad.left, y, width: innerWidth, height: cellHeight };
        if (i > 0)
          dividers.push({ x1: pad.left, y1: y - gap / 2, x2: pad.left + innerWidth, y2: y - gap / 2 });
        y += cellHeight + gap;
        children.push(item);
      });
      contentHeight = Math.max(contentHeight, y - gap - pad.top);
      if (
        (style.autoHeight === 'natural' || style.autoHeight === 'fixed') &&
        innerHeight !== undefined &&
        contentHeight > innerHeight + EPSILON
      )
        warn('sizes-exceed', line);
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
        clip: !!placed.style.autoWidth || placed.style.overflow !== 'grow',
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
