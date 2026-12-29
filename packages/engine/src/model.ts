/**
 * 중간 결과 형식과 경고. 단계들은 이 형식으로만 이어진다 (의존 규칙 4).
 */
import type { MessageCode } from './tables';

export interface Warning {
  severity: 'recoverable' | 'fatal';
  code: MessageCode;
  /** 진단 번호. 예: MDV1004 */
  ref: string;
  message: string;
  /** 문서 기준 줄 번호 (1부터) */
  line: number;
  origin?: { blockId: string; line: number };
  /** 고칠 글이 하나로 정해질 때만 있다. 엔진은 원문을 바꾸지 않는다 */
  fix?: LineFix;
}

/** 줄 하나의 고침. 앞뒤 공백을 뺀 줄 전체를 바꾼다 */
export interface LineFix {
  from: string;
  to: string;
  /** 같은 자리에 같은 이름을 먼저 적은 줄 (블록의 startLine 기준). 고치면 그 값을 덮는다. 그 줄도 옛 표기일 수 있다 */
  overrides?: number;
}

export interface SourceBlock {
  id: string;
  source: string;
  /** 블록 내용 첫 줄의 문서 기준 줄 번호 (1부터). 모르면 0 */
  startLine: number;
}

/** 원문에 적힌 값과 그 줄 번호 */
export interface SourceValue {
  /** 조각의 값이 바깥 자리 하나를 가리킬 때만 있다. */
  reference?: string;
  template?: TextPart[];
  value: string;
  line: number;
}

export interface Location {
  blockId: string;
  line: number;
}

/** 정의 안의 실제 줄과 바깥에서 안쪽 순서의 사용 위치. */
export interface LayoutNode {
  /** 연결 이름과 이 자리에 펼친 조각 이름. 조각 안의 이름은 연결에 쓰지 않는다. */
  name?: string;
  definitions?: string[];
  kind: string;
  flow?: 'column' | 'row';
  box: Box;
  frame: Box;
  paddingBoxes: Box[];
  gapBoxes: Box[];
  padding: Insets;
  gap: number;
  source: Location;
  uses: Location[];
  children: LayoutNode[];
}

export type TextPart =
  string | { name: string; raw: string; line?: number; unbraced?: boolean; hint?: string };

export interface AstNode {
  template?: TextPart[];
  localName?: string;
  definitions?: string[];
  origin?: Location;
  uses?: Location[];
  kind: string;
  /** 편의 표기를 풀기 전의 종류. 진단은 원문에 적을 수 있는 속성을 제안한다. */
  sourceKind?: string;
  name?: string;
  /** 한 줄 내용, 또는 여러 줄 글자 구간으로 적은 내용 (줄마다 앞뒤 공백을 뗀 것) */
  text: string;
  /** @크기 로 적은 값. 예: "30%", "120" */
  size?: string;
  attrs: Record<string, SourceValue>;
  /** children 이 'body' 인 종류의 본문 */
  body?: string;
  /** 본문의 첫 줄(빈 줄 제외)의 문서 기준 줄 번호 */
  bodyLine?: number;
  slotId?: string;
  /** 내용이 $이름 하나에 채운 값일 때: 그 값을 적은 줄 */
  valueLine?: number;
  children: AstNode[];
  line: number;
  /** 조각을 쓰는 줄(use)에서만: 조각의 $이름 자리에 넣을 값 */
  values?: Record<string, SourceValue>;
  /** 조각을 쓰는 줄(use)에서만: 부모의 each 로 물려받은 속성. 조각 자신의 속성보다 약하다 */
  inherited?: Record<string, SourceValue>;
}

export type ConnectionKind = '->' | '--' | '<->';

export interface Connection {
  from: string;
  to: string;
  kind: ConnectionKind;
  label?: string;
  template?: TextPart[];
  lineAttrs?: Record<string, SourceValue>;
  labelAttrs?: Record<string, SourceValue>;
  line: number;
}

/** 블록의 역할. draw: 그림, define: 정의, use: 사용, config: 문서 설정, help: 안내 */
export type BlockRole = 'draw' | 'define' | 'use' | 'config' | 'help';

export interface ParsedBlock {
  id: string;
  role: BlockRole;
  /** define, use 의 대상 이름 */
  refName?: string;
  /** 블록 전체의 속성. config 블록에서는 설정값 */
  attrs: Record<string, SourceValue>;
  roots: AstNode[];
  connections: Connection[];
  /** placeholder 에 채울 값 (--- 아래, 또는 use 블록) */
  values: Record<string, SourceValue>;
  warnings: Warning[];
  /** 설정 블록이 정의한 스타일. 문서의 모든 블록이 쓴다 */
  styles?: Record<string, Record<string, SourceValue>>;
  /** 블록 안에 정의한 조각 (define 이름 아래에 들여쓴 것) */
  parts?: Record<string, { nodes: AstNode[]; line: number }>;
  /** 구조를 알 수 없어 그릴 수 없는가 */
  fatal: boolean;
  /** 뜻이 있는 첫 줄의 문서 기준 줄 번호 */
  line: number;
  /** 참조한 정의 블록의 id */
  dependsOn?: string[];
  /** 모양을 가져온 정의 블록의 id. 있으면 오브젝트의 줄 번호는 그 정의 블록의 것이다 */
  definedBy?: string;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Size, Point {}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type Align = 'left' | 'center' | 'right';
export type Overflow = 'clip' | 'grow';
export type Border = 'solid' | 'dashed' | 'dotted' | 'none';

/** 작성자가 지정한 색과 테두리. 지정하지 않은 것은 비어 있고, 그릴 때 기본 색을 쓴다 (ADR-015) */
export interface Paint {
  fill?: string;
  stroke?: string;
  color?: string;
  border?: Border;
}

/** 한 오브젝트에 적용되는 조정값. 엔진 기본값, 블록 속성, 오브젝트 속성의 순으로 덮어쓴 결과다 (ADR-009) */
export interface Style {
  fontSize: number;
  /** 굵은 글자인가 (font-weight: bold) */
  bold: boolean;
  gap: number;
  align: Align;
  overflow: Overflow;
  /** 자동 칸의 폭이 내용 폭인지, 고유 폭이 없어 나눠 받은 몫인지 구별한다. */
  autoWidth?: 'natural' | 'shared';
  /**
   * 자동 행은 내용 높이를 구한 뒤 자리가 모자라면 안쪽까지 줄인다.
   * 안쪽에서 높이를 고정하면 나눈 몫에서 증감하되, 글자 한 줄은 계속 확보한다.
   */
  autoHeight?: 'natural' | 'fit' | 'fixed';
  /** 자식들 사이에 긋는 경계선. 안쪽의 영역들도 물려받는다 */
  divider: Border;
  /** 이 오브젝트의 안쪽 여백 */
  padding: Insets;
  /** 속성을 적지 않은 도형이 쓰는 안쪽 여백 */
  shapePadding: Insets;
  paint: Paint;
  /** 블록 전체에 적은 색. 도형들이 기본으로 쓴다 */
  shapePaint: Paint;
  /** 이 오브젝트의 뒤에 깔린 색: 자신이나 가장 가까운 바깥 오브젝트의 채움색. 색을 적지 않은 글자와 선이 그 위에서 읽히는 색을 쓴다 */
  backdrop?: string;
}

/** 배치 단계가 오브젝트에 크기를 물을 때 주는 조건 */
export interface SizeRequest {
  /** 쓸 수 있는 가장 큰 폭 */
  maxWidth: number;
  /** 정해진 폭. 있으면 정확히 이 폭을 쓴다 */
  width?: number;
  /** 정해진 높이. 있으면 이 높이의 자리다 */
  height?: number;
  /** 넘으면 안 되는 높이. 내용이 작으면 내용 높이를 쓴다 */
  maxHeight?: number;
}

/** 종류의 measure 가 돌려주는 값. 줄 정보는 그리기 단계로 넘어간다 */
export interface Measured extends Size {
  lines?: string[];
  lineHeight?: number;
  /** 바깥이 채울 빈자리인지 */
  slot?: boolean;
}

export interface PlacedNode {
  node: AstNode;
  box: Box;
  style: Style;
  lines?: string[];
  lineHeight?: number;
  slot?: boolean;
  /** 안쪽 여백을 뺀 내용의 자리. 없으면 box 와 같다 */
  content?: Box;
  /** 나눈 칸의 자리. 영역의 배경과 테두리는 여기에 그린다 */
  frame?: Box;
  /** 자식들 사이의 경계선 */
  dividers?: Segment[];
  children: PlacedNode[];
}

export interface SlotPlacement extends Box {
  slotId: string;
  kind: 'md' | 'image';
  clip: boolean;
  source: string;
  /** 칸에 채움색이 있을 때 그 위에서 읽히는 글자색. 없으면 호스트의 글자색을 따른다 */
  color?: string;
}

export interface LaidOutBlock {
  fixedHeight: boolean;
  id: string;
  size: Size;
  roots: PlacedNode[];
  title?: PlacedTitle;
  /** 블록 전체의 배경색 (#rrggbb). 작성자가 적었을 때만 있다 */
  background?: string;
  slots: SlotPlacement[];
  warnings: Warning[];
}

export interface ConnectorLine {
  from: Point;
  to: Point;
  /** 꺾인 자리들. from 에서 to 의 차례. 직선이면 칸이 없다 */
  bends?: Point[];
  kind: ConnectionKind;
  stroke?: string;
  border?: Border;
  label?: {
    fontSize: number;
    color?: string;
    bold: boolean;
    text: string;
    at: Point;
    anchor: 'start' | 'middle' | 'end';
  };
}

/** 블록 위쪽 가운데의 제목 */
export interface PlacedTitle {
  lines: string[];
  lineHeight: number;
  fontSize: number;
  x: number;
  y: number;
}

export type RenderMode = 'embedded' | 'standalone';
