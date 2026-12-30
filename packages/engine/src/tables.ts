/**
 * 기본값 표와 문구 표.
 * 조정할 값과 경고 문구는 여기에만 둔다 (architecture.md 모듈 설명, ADR-009).
 */
export const DEFAULTS = {
  baseWidth: 800,
  margin: 16,
  gap: 24,
  padding: 12,
  fontSize: 14,
  lineHeightRatio: 1.4,
  fontFamily: 'system-ui, sans-serif',
  strokeWidth: 1.5,
  arrowSize: 8,
  /** 둥근 사각형의 모서리 반지름 */
  radius: 8,
  /** 제목과 연결선 라벨의 글자 크기는 기본 글자 크기에서 이만큼 다르다 */
  titleFontDelta: 4,
  labelFontDelta: -2,
  /** 추정 측정의 안전 여유 (ADR-010) */
  estimateSafety: 1.05,
} as const;

/** 색 이름 목록. 이 이름과 16진수 표기만 받는다 (syntax-spec 4절) */
export const COLORS: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#ffffff',
  gray: '#808080',
  lightgray: '#d3d3d3',
  darkgray: '#555555',
  red: '#d9534f',
  lightred: '#f8d7da',
  orange: '#f0ad4e',
  lightorange: '#fde8c8',
  yellow: '#f5d547',
  lightyellow: '#fff6c9',
  green: '#5cb85c',
  lightgreen: '#d4edda',
  blue: '#337ab7',
  lightblue: '#d0e7f9',
  navy: '#1f3a5f',
  purple: '#8e6bbf',
  lightpurple: '#e6dcf5',
  pink: '#e83e8c',
  lightpink: '#fbd9e8',
  brown: '#8b5e3c',
  teal: '#20a39e',
};

/** 도형을 겹쳐 넣을 수 있는 깊이 (잠정값, syntax-spec 8절) */
export const MAX_DEPTH = 3;

export type Defaults = typeof DEFAULTS;

/**
 * 색을 지정하지 않았을 때의 색 (ADR-015).
 * fixed: 단독 파일 빌드와 이미지 저장. 흰 배경에 고정된 색.
 * host: 문서 삽입. 호스트 테마의 글자색을 따르고 배경은 투명하다.
 */
export const PALETTES: Record<'fixed' | 'host', Palette> = {
  fixed: { stroke: '#333333', fill: '#ffffff', text: '#222222', background: '#ffffff' },
  host: { stroke: 'currentColor', fill: 'none', text: 'currentColor', background: 'none' },
};

export type ColorScheme = 'fixed' | 'host';
export interface Palette {
  stroke: string;
  fill: string;
  text: string;
  background: string;
}

export const ALIGNS = ['left', 'center', 'right'] as const;
export const OVERFLOWS = ['clip', 'grow'] as const;
export const ARRANGES = ['pack', 'split'] as const;
export const WEIGHTS = ['normal', 'bold'] as const;
/** 연결선이 가는 길. straight 는 직선, elbow 는 다른 오브젝트를 피해 가로와 세로로 꺾인다 (ADR-034) */
export const ROUTES = ['straight', 'elbow'] as const;
export const LINE_KEYS = ['stroke', 'border', 'route'];
export const LABEL_KEYS = ['color', 'font-size', 'font-weight'];
export const BORDERS = ['solid', 'dashed', 'dotted', 'none'] as const;
/** 어느 오브젝트에나 적을 수 있는 속성 */
export const COMMON_ATTRS = new Set([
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
/** 묶음의 widths는 스타일로 줄 수 있지만 each는 묶음에 직접 적어야 한다. */
export const STYLE_ATTRS = new Set([...COMMON_ATTRS, 'widths', 'route']);
/** 블록 전체에만 적는 속성 */
export const BLOCK_ATTRS = ['title', 'ratio', 'background', 'hide', 'route'];

/** 설정 블록에 적을 수 있는 키. 문서의 모든 블록에 기본으로 깔린다 */
export const CONFIG_KEYS = new Set([
  'font-size',
  'gap',
  'padding',
  'fill',
  'stroke',
  'border',
  'color',
  'overflow',
  'align',
  'divider',
  'arrange',
  'background',
  'font-weight',
  'route',
]);

export const HIDE_VALUES = ['yes', 'true', 'no', 'false'];
export const COLOR_VALUES = [...Object.keys(COLORS), 'none'];
export const ATTRIBUTE_CHOICES: Readonly<Record<string, readonly string[]>> = {
  size: ['auto'],
  align: ALIGNS,
  overflow: OVERFLOWS,
  arrange: ARRANGES,
  'font-weight': WEIGHTS,
  border: BORDERS,
  divider: BORDERS,
  route: ROUTES,
  hide: HIDE_VALUES,
  color: COLOR_VALUES,
  background: COLOR_VALUES,
  stroke: COLOR_VALUES,
  fill: COLOR_VALUES,
};

export const hintText = (suggestion: string) => ` 힌트: "${suggestion}"`;

/**
 * 진단 문구. 도구가 낸 메시지임이 드러나도록 번호와 함께 표시한다 (formatWarning).
 * 문구는 사실만 적는다: 무엇이 잘못됐는가, 도구가 어떻게 처리했는가.
 */
export const MESSAGES = {
  'unknown-line': (arg: string) => `알 수 없는 종류 "${arg}". 해당 줄과 하위 줄을 무시함.`,
  tab: () => '들여쓰기에 탭 문자가 있음. 탭 1개를 공백 2칸으로 처리함.',
  'indent-mismatch': () => '같은 부모에 속한 줄의 들여쓰기가 일치하지 않음.',
  'unclosed-text': () => '여는 """ 에 대응하는 닫는 """ 가 없음.',
  'unclosed-brace': () => '여는 { 에 대응하는 } 가 없음. { 이후를 무시함.',
  'bad-attr': (arg: string) => `속성 형식 오류: "${arg}". "키: 값" 형식이어야 함.`,
  'bad-size': (arg: string) => `크기 형식 오류: "@${arg}". 숫자, 숫자% 또는 auto를 적어야 함.`,
  'stray-text': () => '""" 글자가 속할 오브젝트가 없음.',
  'too-deep': (arg: string) => `도형의 중첩이 허용 깊이(${arg}단계)를 초과함.`,
  'duplicate-name': (arg: string) => `이름 "${arg}" 중복. 연결선은 먼저 정의된 오브젝트를 가리킴.`,
  'missing-ref-name': (arg: string) => `"${arg}" 뒤에 이름이 없음.`,
  'bad-value-line': (arg: string) => `값 형식 오류: "${arg}". "$이름 = 값" 형식이어야 함.`,
  'connection-indent': () => '연결 줄에 들여쓰기가 있음. 연결 줄은 들여쓰지 않음.',
  'bad-value': (arg: string) => `속성 값 오류: "${arg}". 기본값을 적용함.`,
  'negative-size': (arg: string) =>
    `"${arg}"의 계산 결과가 0 미만임. ${arg.startsWith('font-size:') ? 1 : 0}을 적용함.`,
  'bad-ratio': (arg: string) => `ratio 형식 오류: "${arg}". "16:9" 형식이어야 함.`,
  'height-ratio-without-ratio': () =>
    '나눌 높이가 없어 내용 높이를 적용함. 블록에 ratio 또는 부모 영역에 height를 지정해야 함.',
  'ratio-broken': () => '내용이 화면보다 커서 ratio 를 유지하지 못함.',
  'auto-shrunk': (axis: string) =>
    axis === 'width'
      ? '남은 폭이 부족해 자동 칸이나 폭을 증감한 칸을 요청 폭에 비례해 줄임. 고정 폭이나 간격을 줄여 공간을 확보할 수 있음.'
      : '남은 높이에 맞춰 자동 칸의 높이를 비례해 줄임. 높이나 간격을 조정하거나 overflow: grow를 지정할 수 있음.',
  'sizes-exceed': () => '자식 크기의 합이 사용 가능한 크기를 초과함.',
  'unknown-attr': (arg: string) => `알 수 없는 속성 "${arg}". 무시함.`,
  'image-standalone': () => '단독 파일의 이미지는 미지원. 자리만 표시함.',
  'missing-value': (arg: string) => `"$${arg}" 에 대응하는 값이 없음.`,
  'unused-value': (arg: string) => `값 "${arg}" 에 대응하는 자리가 없음.`,
  'unknown-define': (arg: string) => `정의 "${arg}" 를 문서에서 찾을 수 없음.`,
  'duplicate-define': (arg: string) => `정의 "${arg}" 중복. 먼저 정의된 것을 적용함.`,
  'define-has-errors': (arg: string) => `정의 "${arg}" 에 오류가 있음. 정의 블록의 진단을 확인할 것.`,
  'define-broken': (arg: string) => `정의 "${arg}" 의 렌더링 실패로 이 블록을 렌더링할 수 없음.`,
  'no-ref-standalone': () =>
    '단독 파일에서 참조할 정의가 없음. 같은 파일에 "define 이름"을 적고 그 아래에 내용을 들여쓸 것. "$이름 = 값" 줄은 use 아래에 들여쓸 것.',
  'not-supported-yet': (arg: string) => `미지원 기능: ${arg}`,
  'no-children': (arg: string) => `"${arg}" 는 하위 오브젝트를 가질 수 없음. 해당 줄과 하위 줄을 무시함.`,
  'unknown-name': (arg: string) => `연결선의 대상 "${arg}" 를 찾을 수 없음.`,
  'md-plain': () => 'md 영역을 서식 없이 글자로 표시함.',
  empty: () => '렌더링할 오브젝트가 없음.',
  internal: (arg: string) => `내부 오류: ${arg}`,
  'bad-style': (arg: string) => `스타일 정의 형식 오류: "${arg}". "style 이름 {속성}" 형식이어야 함.`,
  'duplicate-style': (arg: string) => `스타일 "${arg}" 중복. 나중에 정의된 것을 적용함.`,
  'unknown-style': (arg: string) => `스타일 "${arg}" 를 찾을 수 없음. 무시함.`,
  'unknown-part': (arg: string) => `조각 "${arg}" 를 찾을 수 없음. 그 자리를 비움.`,
  'part-cycle': (arg: string) => `조각 "${arg}" 가 자기 자신을 참조함. 그 자리를 비움.`,
  'part-connection': () => '조각 안의 연결 줄은 지원하지 않음. 연결은 블록 맨 바깥에 적어야 함.',
  'table-ragged': (arg: string) => `표의 행마다 칸 수가 다름 (${arg}). 모자란 칸을 비움.`,
  'table-merge': (arg: string) => `칸을 합칠 수 없음: ${arg}. 합치기를 무시함.`,
  'repeat-header': () => 'repeat의 첫 행에 중복과 빈칸 없이 $변수, # 또는 .을 적어야 함. 이 묶음을 건너뜀.',
  'quote-text': (arg: string) => {
    const quoted = /^"(?:[^"\\]|\\.)*"/.exec(arg)?.[0];
    if (quoted && quoted.length < arg.length) {
      return /[@{]/.test(arg[quoted.length]!)
        ? '닫는 큰따옴표와 크기 또는 속성 사이에 공백이 필요함.'
        : '닫는 큰따옴표 뒤에 글자가 남음. 내용 전체를 큰따옴표 안에 넣어야 함.';
    }
    // UTF-16 대리 쌍의 한가운데에 걸린 경계는 한 칸 앞으로 옮긴다.
    const boundary = (at: number) => (/[\uDC00-\uDFFF]/.test(arg.charAt(at)) ? at - 1 : at);
    const start = boundary(Math.max(0, arg.search(/["$]/) - 24));
    const end = boundary(start + 64);
    const excerpt = (start ? '…' : '') + arg.slice(start, end) + (arg.length > end ? '…' : '');
    return `‘${excerpt}’처럼 기호나 변수가 섞인 글 전체를 큰따옴표로 감싸야 함. 예) "안녕 $이름"`;
  },
  'bad-escape': () => '알 수 없는 이스케이프입니다. \\" 또는 \\$ 또는 \\\\를 쓰세요.',
  'bad-variable': () => '변수 이름은 문자나 밑줄로 시작합니다. 달러 기호는 \\$로 적으세요.',
  'bad-connection': (problem: string) => {
    if (problem === 'space') return '도착점과 선 속성의 { 사이에 공백을 넣으세요.';
    if (problem === 'brace') return '선 속성의 여는 { 를 } 로 닫으세요.';
    if (problem === 'colon') return '선 속성 뒤에 라벨을 쓸 때는 콜론(:)을 넣으세요.';
    if (problem === 'label-colon') return '라벨 앞에 콜론(:)을 넣으세요. 예) #시작 -> #끝 : 라벨';
    if (problem === 'label-style-colon')
      return '라벨 앞에 콜론(:)을 넣으세요. 라벨의 스타일은 콜론 뒤에, 선 스타일은 출발점 앞에 둡니다. 예) #시작 -> #끝 : .강조 라벨';
    if (problem === 'style-before-colon')
      return '스타일은 도착점과 콜론 사이에 둘 수 없습니다. 선 스타일은 출발점 앞에, 라벨의 스타일은 콜론 뒤에 둡니다. 예) .선 #시작 -> #끝 : .강조 라벨';
    return '연결 양쪽에 #이름을 쓰세요. 예) #시작 -> #끝. 선 스타일은 출발점 앞에 적으세요.';
  },
  'repeat-style': (arg: string) => `스타일 "${arg}" 앞에 점을 붙이세요. 예) .강조`,
  'repeat-empty': () => 'repeat에 값 행이 없음.',
  'repeat-columns': (arg: string) => `repeat의 칸 수가 다름 (${arg}). 이 행을 건너뜀.`,
  'repeat-name': (arg: string) =>
    arg
      ? `연결 이름 "${arg}"을 사용할 수 없음. # 열에는 #이름을 적어야 함.`
      : 'repeat 줄에는 공통 이름을 붙일 수 없음. # 열에 행마다 이름을 적어야 함.',
  'table-empty': () => '표에 행이 없음.',
  'duplicate-config': () => '설정 블록 중복. 먼저 적은 설정 블록을 적용함.',
  'bad-config-line': (arg: string) =>
    `설정 블록에 쓸 수 없는 줄: "${arg}". "키: 값" 또는 style 정의만 허용함.`,
  'image-not-found': (arg: string) => `이미지를 불러올 수 없음: "${arg}". 자리만 표시함.`,
  'image-remote': (arg: string) => `웹 주소의 이미지는 이미지 파일에 포함하지 않음: "${arg}". 자리만 표시함.`,
} as const;

export type MessageCode = keyof typeof MESSAGES;

/**
 * 진단 번호. 한 번 정한 번호는 바꾸지 않는다. 새 진단은 뒤에 덧붙인다.
 * 1xxx 구문, 2xxx 속성과 값, 3xxx 배치, 4xxx 이름·정의·스타일 참조, 5xxx 실행 환경, 9xxx 내부.
 */
export const MESSAGE_NUMBERS: Record<MessageCode, number> = {
  'unknown-line': 1001,
  tab: 1002,
  'indent-mismatch': 1003,
  'unclosed-text': 1004,
  'unclosed-brace': 1005,
  'stray-text': 1006,
  'connection-indent': 1007,
  'no-children': 1008,
  'too-deep': 1009,
  empty: 1010,
  'bad-attr': 2001,
  'bad-size': 2002,
  'bad-value': 2003,
  'bad-ratio': 2004,
  'unknown-attr': 2005,
  'bad-value-line': 2006,
  'bad-style': 2007,
  'negative-size': 3001,
  'height-ratio-without-ratio': 3002,
  'ratio-broken': 3003,
  'sizes-exceed': 3004,
  'auto-shrunk': 3005,
  'duplicate-name': 4001,
  'unknown-name': 4002,
  'missing-ref-name': 4003,
  'missing-value': 4004,
  'unused-value': 4005,
  'unknown-define': 4006,
  'duplicate-define': 4007,
  'define-has-errors': 4008,
  'define-broken': 4009,
  'duplicate-style': 4010,
  'unknown-style': 4011,
  'duplicate-config': 4012,
  'unknown-part': 4020,
  'part-cycle': 4021,
  'part-connection': 4022,
  'table-ragged': 2010,
  'table-merge': 2011,
  'table-empty': 2012,
  'repeat-header': 2013,
  'repeat-empty': 2014,
  'repeat-columns': 2015,
  'repeat-name': 2016,
  'bad-config-line': 1011,
  'quote-text': 1012,
  'bad-escape': 1013,
  'bad-variable': 1014,
  'bad-connection': 1015,
  'repeat-style': 2017,
  'image-not-found': 5005,
  'image-remote': 5006,
  'image-standalone': 5001,
  'no-ref-standalone': 5002,
  'not-supported-yet': 5003,
  'md-plain': 5004,
  internal: 9001,
};

/** /help 에 보이는 간추린 문법. 자세한 것은 문법 가이드에 있다 */
export const HELP_SUMMARY = [
  '줄의 종류',
  '  종류 #이름 .스타일 내용 @크기 {속성}    오브젝트 (종류만 필수)',
  '  키: 값                                  속성 (들여쓰면 위 오브젝트의, 아니면 블록의)',
  '  #a -> #b : 라벨   #a -- #b   #a <-> #b      연결 (#이름끼리. 들여쓰지 않음)',
  '  .선 #a -> #b {stroke:red} : .강조 "오류 $코드" {color:navy}    선과 라벨 꾸미기',
  '  #a -> #b {route: elbow}                    다른 오브젝트를 피해 꺾이는 선',
  '',
  '놓기      rows(위아래)  cols(좌우)   들여쓴 줄은 위 오브젝트의 자식',
  '          자식이 모두 도형이면 모으고, md/image 나 @크기가 있으면 칸으로 나눔',
  '크기      @120 고정 · @30% 비율 · @auto 또는 size: auto 내용 크기 · 생략하면 남은 공간을 나눔',
  '          칸은 size 또는 @크기, 칸 안 도형은 width와 height로 조정. @40px 대신 @40',
  '순서      아래 속성 줄 > {속성} > 오른쪽 스타일 > 왼쪽 스타일 > 부모 each',
  '도형      box  round  group  circle  diamond  text',
  '표        table {head: 1, widths: 30% * *} 아래에 | 칸 | 칸 |   합치기: < (왼쪽) ^ (위)',
  '내용      md(아래에 Markdown)   image 경로',
  '',
  '속성      width height padding gap font-size font-weight align overflow arrange widths',
  '          fill stroke border color divider      색: 이름 또는 #rrggbb',
  '블록      title  ratio(16:9)  background  route',
  '스타일    style 이름 {속성}   →   종류 .이름 내용   /   부모에 each: 이름',
  '문장      text "안녕 $이름"   text "${이름}입니다"   글자로 표시할 기호는 \\" 또는 \\$ 또는 \\\\',
  '양식      $이름 자리 + --- 아래 "$이름 = 값"   /   define 이름, use 이름',
  '조각      define 이름 아래에 들여써서 정의   →   use 이름 아래에 들여쓴 "$이름 = 값"',
  '반복      repeat 이름 .스타일 @크기 아래에 | # | . | $값이름 | 과 자료 행 (이름과 스타일 열은 선택)',
  '가이드    가이드를 켜고 칸을 가리키면 포인터 옆에 #이름과 조각 이름 표시. 클릭해 고정하고 Esc로 해제',
  '설정      config 블록: 문서 전체의 기본 속성과 스타일',
].join('\n');
