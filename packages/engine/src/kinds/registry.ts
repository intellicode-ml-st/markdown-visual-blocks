/**
 * 종류 등록부. 종류별 처리는 종류 정의에만 둔다 (의존 규칙 5, ADR-005).
 * 종류는 자기 성질을 선언하고, 배치 단계는 그 선언만 보고 계산한다.
 */
import type { Measurer } from '../measurer';
import type {
  LineFix,
  AstNode,
  Box,
  Insets,
  Measured,
  PlacedNode,
  Point,
  RenderMode,
  SizeRequest,
  Style,
} from '../model';
import type { Defaults, MessageCode, Palette } from '../tables';

/** 이미지의 원문 경로 → 그림에 넣을 자료. null 은 읽지 못한 것 */
export type ImageTable = Record<string, { href: string; width: number; height: number } | null>;

export interface LayoutContext {
  measurer: Measurer;
  mode: RenderMode;
  defaults: Defaults;
  /** 이 오브젝트에 적용되는 조정값 */
  style: Style;
  /** 단독 빌드에서 그림에 넣을 이미지. 바깥이 읽어서 넘긴다. 엔진은 파일을 읽지 않는다 */
  images?: ImageTable;
  warn(code: MessageCode, line: number, arg?: string): void;
}

export interface DrawContext {
  mode: RenderMode;
  images?: ImageTable;
  defaults: Defaults;
  palette: Palette;
}

/** 종류가 자신을 다른 오브젝트들로 풀 때 해석 단계에서 받는 것 */
export interface ExpandContext {
  warn(code: MessageCode, line: number, arg?: string, fix?: LineFix): void;
  /** 이 블록에서 쓸 수 있는 스타일 이름 */
  styleNames: ReadonlySet<string>;
  /** 만든 오브젝트에 스타일을 준다 (.이름 을 적은 것과 같다) */
  useStyle(node: AstNode, name: string): void;
  /** 오브젝트 줄들을 해석한다. line 은 첫 줄의 문서 기준 줄 번호 */
  parseObjects(source: string, line: number): AstNode[];
}

export interface KindDefinition {
  name: string;
  /** none: 자식 없음, objects: 오브젝트 줄, body: 아래 들여쓴 본문 전부 */
  children: 'none' | 'objects' | 'body';
  /** 중첩 3단계에 세는지 */
  countsAsDepth: boolean;
  /**
   * 도형인가 영역인가. 도형은 내용에 맞춘 크기를 갖고 안쪽 여백이 있다.
   * 영역은 받은 자리의 폭을 채운다 (ADR-016 의 모으기와 나누기를 가른다).
   */
  shape: boolean;
  /** 나눈 칸에 들어가도 칸을 채우지 않고 내용에 맞춘 크기를 지킨다 (원이 옆으로 늘어나지 않게) */
  keepsShape?: boolean;
  /** 자식을 놓는 방향. 자식을 받는 종류만 적는다 */
  flow?: 'row' | 'column';
  /**
   * 기본 세로 묶음: 여러 오브젝트를 하나로 묶어야 할 때 단계가 쓰는 종류 (예: 정의를 펼친 결과가 여럿일 때).
   * 등록부에서 이 성질은 한 종류에만 켠다
   */
  defaultStack?: boolean;
  /** 바깥이 채우는 빈자리의 종류 */
  slot?: 'md' | 'image';
  /** grow로 높이를 늘린 뒤에도 빈자리 밖의 내용은 가린다 */
  clipSlot?: boolean;
  /**
   * 편의 표기인 종류: 자신을 다른 종류의 오브젝트들로 푼다. 해석 단계가 부르고, 돌려준 것이 그 자리에 들어간다.
   * 뒤 단계는 풀린 결과만 본다.
   */
  expand?(node: AstNode, ctx: ExpandContext): AstNode | undefined;
  /** 자식 둘레에 이 종류가 차지하는 자리 (제목 등). minWidth 는 그 내용이 들어갈 안쪽 폭이다 */
  inset?(
    node: AstNode,
    request: SizeRequest,
    ctx: LayoutContext,
  ): Insets & { minWidth: number; lines?: string[]; lineHeight?: number };
  /** 자식이 있을 때 제목 글자가 놓인 자리. 연결선이 비킨다 */
  titleArea?(placed: PlacedNode, measurer: Measurer): Box | undefined;
  /** 주어진 조건에서의 크기. 자식을 놓는 종류에서는 자식이 없을 때 쓴다 */
  measure?(node: AstNode, request: SizeRequest, ctx: LayoutContext): Measured;
  /** 연결선이 닿는 가장자리 위의 점 */
  anchor(box: Box, toward: Point): Point;
  draw(placed: PlacedNode, ctx: DrawContext): string;
  /** 이 종류가 직접 읽는 속성의 값 예시 */
  attributeExamples?: Readonly<Record<string, string>>;
  /** /help 와 종류별 예제 검사에 쓴다 */
  helpExample: string;
}

// 해석·채우기 단계에서 처리한 속성도 원문을 쓰거나 오타를 고칠 때는 후보에 포함한다.
export function objectAttributes(def?: KindDefinition): string[] {
  return [
    'id',
    'size',
    ...(def?.flow ? ['each', 'widths'] : []),
    ...Object.keys(def?.attributeExamples ?? {}),
  ];
}

export class KindRegistry {
  private readonly kinds = new Map<string, KindDefinition>();

  register(def: KindDefinition): this {
    if (!def.helpExample.trim()) throw new Error(`예제가 없는 종류는 등록할 수 없다: ${def.name}`);
    this.kinds.set(def.name, def);
    return this;
  }

  get(name: string): KindDefinition | undefined {
    return this.kinds.get(name);
  }

  /**
   * 기본 세로 묶음 성질을 켠 종류의 이름. 없으면 등록부 구성의 프로그래밍 오류다
   * (사용자 입력이 닿지 않는다. register 가 예제 없는 종류를 거절하는 것과 같다)
   */
  defaultStack(): string {
    for (const def of this.kinds.values()) if (def.defaultStack) return def.name;
    throw new Error('기본 세로 묶음 성질을 가진 종류가 등록되지 않았다');
  }

  names(): string[] {
    return [...this.kinds.keys()];
  }
}
