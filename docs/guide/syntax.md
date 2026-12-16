# 문법 가이드

Markdown 문서 안에 언어 이름이 `mdv`인 코드 블록을 두면 그 자리에 그림이 그려집니다. 좌표와 크기는 적지 않습니다. 무엇이 무엇 안에 있는지만 들여쓰기로 적습니다.

이 페이지의 예제는 모두 왼쪽이 적은 것, 오른쪽이 그려진 것입니다. 오른쪽 그림은 이 문서를 만들 때의 엔진이 실제로 그린 결과입니다. 예제에 마우스를 올리면 나오는 "직접 고쳐 보기"를 누르면 그 예제가 [플레이그라운드](playground.html)에서 열립니다.

## 1. 가장 짧은 예

도형의 종류를 적고 그 뒤에 글자를 적습니다. `cols` 아래에 들여쓴 것들은 왼쪽에서 오른쪽으로 놓입니다.

```mdv
cols
  box 요청
  box 처리
  box 응답
```

도형에 `#이름`을 붙이면 맨 아래에서 화살표로 이을 수 있습니다.

```mdv
cols
  box #a 요청
  box #b 처리
  box #c 응답
a -> b
b -> c
```

## 2. 줄의 세 종류

블록 안의 줄은 세 가지뿐입니다.

| 줄 | 모양 | 예 |
|---|---|---|
| 오브젝트 줄 | `종류 #이름 내용 @크기 {속성}` | `box #auth 인증 @30% {fill: lightblue}` |
| 속성 줄 | `키: 값` | `fill: lightblue` |
| 연결 줄 | `이름 -> 이름 : 라벨` | `order -> db : 저장` |

- 오브젝트 줄에서 꼭 필요한 것은 종류뿐입니다. 나머지는 빼도 되고, 적을 때는 위의 순서를 지킵니다.
- 들여쓴 줄은 바로 위의 덜 들여쓴 오브젝트에 속합니다. 들여쓰기는 공백으로 합니다.
- 빈 줄과 `//`로 시작하는 줄은 무시합니다.

속성은 두 가지로 적을 수 있고 뜻은 같습니다.

```mdv
cols
  box 한 줄로 {fill: lightblue, border: dashed}
  box 여러 줄로
    fill: lightblue
    border: dashed
```

## 3. 놓는 방법

### rows 와 cols

`rows`는 위에서 아래로, `cols`는 왼쪽에서 오른쪽으로 놓습니다. 서로 안에 넣을 수 있습니다.

```mdv
cols
  box 왼쪽
  rows
    box 오른쪽 위
    box 오른쪽 아래
```

블록 맨 위에 그냥 나열하면 위에서 아래로 놓입니다.

```mdv
box 첫째
box 둘째
```

### 모으기와 나누기

자식이 **모두 도형**이면 내용 크기대로 가운데에 모읍니다. 위의 예들이 그렇습니다.

`md`나 `image` 같은 **영역이 하나라도 있거나 `@크기`를 적으면** 자리를 칸으로 나눕니다. 이때는 도형도 자기 칸을 채우고, 같은 줄의 도형은 높이가 같아집니다.

```mdv
cols
  box 도형
  md
    영역이 있으면
    칸을 나눕니다.
```

기본 동작을 뒤집으려면 `arrange`를 적습니다. `arrange: split`은 항상 나누고 `arrange: pack`은 항상 모읍니다.

```mdv
cols {arrange: split}
  box 왼쪽
  box 오른쪽
```

나눈 칸 안에서 도형 몇 개만 모으고 싶으면 안쪽 `cols`나 `rows`로 한 번 감쌉니다.

```mdv
cols
  cols
    box 가
    box 나
  md
    왼쪽 칸 안에서는
    도형 둘이 모입니다.
```

### 크기: @크기

`@크기`는 부모가 놓는 방향의 크기입니다. `cols` 안에서는 폭, `rows` 안에서는 높이입니다. `@30%`는 비율, `@120`은 기준 폭 800에서의 크기입니다. 크기를 적지 않은 형제들은 남은 자리를 똑같이 나눕니다.

```mdv
cols
  box 30% @30%
  box 나머지의 절반
  box 나머지의 절반
```

### 내용에 맞추는 `@auto`

제목과 안내문에는 글이 들어갈 만큼만 높이를 주고, 가운데 줄이 남은 자리를 쓰게 합니다. 그 안에서 상태 표시 두 개는 각자 글자와 여백만큼 폭을 차지합니다.

```mdv
ratio: 16:9
rows
  text 처리 내역 @auto
  cols
    round 접수 @auto
    text 신청서를 확인했습니다
    round 완료 {size: auto}
  text 다음 단계는 담당자에게 문의하세요 @auto
```

고정 크기와 비율을 먼저 배정하고 `@auto` 칸을 잽니다. `rows`에서는 줄바꿈한 높이를, `cols`에서는 안쪽 자식과 여백까지 포함한 폭을 씁니다. 고유 폭을 알 수 없는 Markdown과 이미지는 크기를 생략한 칸들과 남은 폭을 나눕니다.

고정 화면에서 `rows @auto` 안에 `@30%`와 `@70%`를 적으면 두 칸의 내용이 3대 7로 들어갈 높이를 먼저 구합니다. 예를 들어 첫 칸에 높이 60이 필요하면 두 칸을 합쳐 최소 200을 확보하고 여백과 간격을 더합니다. Markdown 행에 `@auto {height: +20}`을 적으면 본문 높이에 20을 더합니다. 비율 칸에 `height: +20`을 적어도 필요한 높이를 구할 때 한 번만 더합니다.

자리가 모자라면 자동 칸을 비례해서 줄이고 경고합니다. `cols`에서는 그림 폭이 고정되어 있어 `overflow: grow`를 써도 자동 칸의 폭이 줄어듭니다. 자동 칸 안에서 `width: +40`으로 늘린 영역도 옆 칸과 폭을 나눠 씁니다. 한 단어가 자동 칸보다 길면 Markdown 본문은 칸의 경계에서 잘립니다. 고정 폭이나 간격을 줄여 공간을 확보하세요.

`rows`에서 행 높이를 유지하려면 `overflow: grow`를 쓰세요. 이때 그림이 지정한 비율보다 높아질 수 있습니다. 자동 행의 도형은 모으기와 나누기 모두 글자 한 줄이 들어갈 높이를 남깁니다. 이 때문에 화면이 더 길어지면 MDV3003 경고가 나옵니다. 단, `height: 10`이나 세로 칸의 `@10`처럼 높이를 직접 정하면 한 줄보다 낮아도 그 높이를 유지합니다. 단독 SVG에서 Markdown 본문은 온전히 들어가는 줄만 표시합니다.

높이 제한이 없는 문서의 행은 원래대로 내용만큼 높아집니다. `arrange: pack`을 직접 적으면 모으기가 우선합니다.

### 고정 화면: ratio

블록 맨 위에 `ratio`를 적으면 높이가 정해진 화면이 됩니다. 높이를 비율로 나누는 것(`rows` 안의 `@N%`)은 이때만 쓸 수 있습니다.

```mdv
ratio: 16:9
rows
  text 3분기 실험 결과 @15%
  cols
    box 그림 가 @50%
    rows
      box 그림 나
      box 그림 다
```

### 제목: title

```mdv
title: 요청 처리 흐름
cols
  box 요청
  box 처리
```

## 4. 도형

| 종류 | 모양 | 자식 |
|---|---|---|
| `box` | 사각형 | 받음 |
| `round` | 둥근 사각형 | 받음 |
| `group` | 제목이 붙은 테두리. 속이 비어 있음 | 받음 |
| `circle` | 원. 글자가 길면 타원. 나눈 칸에 들어가도 늘어나지 않고 칸의 가운데에 놓인다. 크기는 `width`, `height`로 바꾼다 | 받지 않음 |
| `diamond` | 마름모 | 받지 않음 |
| `text` | 테두리 없는 글자 | 받지 않음 |

```mdv
cols
  box 사각형
  round 둥근 사각형
  circle 원
  diamond 마름모
  text 글자만
```

`box`, `round`, `group`은 다른 오브젝트를 담을 수 있습니다. 자식이 있으면 도형의 글자는 위쪽의 제목이 됩니다. 자식은 위에서 아래로 놓이고, 옆으로 놓으려면 안에 `cols`를 둡니다.

```mdv
cols
  group 서버
    box 인증
    box 주문 처리
  group 저장소
    cols
      circle DB
      circle 캐시
```

도형 안에 도형을 넣는 깊이는 세 단계까지입니다. 넘으면 경고하고 그립니다.

### 긴 글자

글자는 도형의 폭 안에서 줄을 바꿉니다. 한글은 글자 단위, 영문은 단어 단위입니다. 높이가 정해진 자리를 넘으면 잘라 내고 말줄임표를 붙입니다.

```mdv
cols
  box 폭을 정하면 글자가 그 안에서 줄을 바꿉니다 {width: 160}
  box 높이까지 정하면 넘는 부분은 잘라 내고 말줄임표를 붙입니다 {width: 160, height: 64}
  box 늘리고 싶으면 overflow 를 grow 로 적습니다 {width: 160, height: 64, overflow: grow}
```

### 여러 줄 글자

줄을 직접 나누려면 `"""`로 감쌉니다. 그 사이는 문법으로 해석하지 않습니다.

```mdv
box
  """
  첫째 줄
  둘째 줄 -> 화살표가 아닙니다
  """
```

## 5. 내용 영역

### md: Markdown

`md` 아래에 들여쓴 것은 전부 일반 Markdown입니다. 문서의 다른 곳과 똑같이 그려집니다.

```mdv
cols
  box 실험 조건 @30%
  md
    - 온도 **25도**
    - 반복 `3회`
    - 자세한 것은 [문서](https://example.com)
```

### image: 이미지

`image` 뒤에 경로나 웹 주소를 적습니다. 경로는 문서 파일을 기준으로 합니다. 이미지 파일로 만들 때(단독 파일 빌드, 블록 이미지 저장)는 로컬 파일(PNG, JPEG, GIF, SVG)만 그림에 들어가고, 웹 주소는 자리만 표시합니다. 높이가 정해진 칸에서는 칸 안에 비율을 지켜 들어가고, 아니면 그 폭에서의 이미지 높이를 따릅니다.

```
cols
  image ./fig-a.png @40%
  md
    그림 설명
```

## 6. 크기와 여백 조정

| 속성 | 뜻 |
|---|---|
| `width`, `height` | 오브젝트의 크기 |
| `padding` | 가장자리와 내용 사이. 값 하나(네 변) 또는 둘(세로, 가로) |
| `gap` | 자식들 사이의 간격 |
| `font-size` | 글자 크기 |
| `align` | 글자의 정렬. `left`, `center`, `right` |
| `overflow` | 넘칠 때 `clip`(자르기, 기본) 또는 `grow`(늘리기) |

값 앞에 `+`나 `-`를 붙이면 자동으로 계산된 값에서 그만큼 더하거나 뺍니다. 전체를 다시 정하지 않고 조금만 고칠 때 씁니다.

```mdv
cols
  box 그대로
  box 폭 +40 {width: +40}
  box 여백 +8 {padding: +8}
  box 글자 +4 {font-size: +4}
```

```mdv
cols {gap: 4}
  box 간격을
  box 좁게
  box 놓습니다
```

블록 맨 위에 적은 `gap`, `padding`, `font-size`는 그 블록 전체의 기본이 됩니다.

```mdv
font-size: 12
gap: 8
cols
  box 작게
  box 촘촘하게
```

## 7. 색과 테두리

| 속성 | 뜻 | 값 |
|---|---|---|
| `fill` | 채움색 | 색, `none` |
| `stroke` | 테두리 색 | 색 |
| `border` | 테두리 모양 | `solid`, `dashed`, `dotted`, `none` |
| `color` | 글자색 | 색 |

색은 이름이나 16진수 코드(`#rgb`, `#rrggbb`)로 적습니다.

```mdv
cols
  box 이름 {fill: lightblue}
  box 코드 {fill: #fde8c8, stroke: #c0392b}
  box 점선 {border: dashed}
  box 어두운 색 {fill: navy}
  box 글자색 {color: red}
```

- 색을 적지 않은 선과 글자는 문서에서 보는 테마의 글자색을 따릅니다. 이미지로 내보낼 때는 흰 배경에 검은 선입니다.
- 적은 색은 어디서나 같습니다.
- 채움색을 적은 도형의 글자는 그 색 위에서 읽히는 색으로 자동으로 정해집니다.

색 이름: `black`, `white`, `gray`, `darkgray`, `red`, `orange`, `yellow`, `green`, `blue`, `navy`, `purple`, `pink`, `brown`, `teal`, 그리고 옅은 색 `lightgray`, `lightred`, `lightorange`, `lightyellow`, `lightgreen`, `lightblue`, `lightpurple`, `lightpink`.

블록 맨 위에 적은 `fill`, `stroke`, `border`, `color`는 그 블록 도형들의 기본이 됩니다.

```mdv
fill: lightyellow
cols
  box 기본을 따름
  box 기본을 따름
  box 따로 적음 {fill: white}
```

## 8. 칸 꾸미기

### 경계선: divider

`rows`나 `cols`에 `divider`를 적으면 자식들 사이에 선을 긋습니다. 안쪽의 `rows`와 `cols`도 물려받고, `divider: none`으로 끕니다.

```mdv
cols {divider: dashed}
  md
    **왼쪽**
  md
    **가운데**
  md
    **오른쪽**
```

### 빈틈 없이: gap 0

```mdv
cols {gap: 0}
  box 칸이
  box 서로
  box 붙습니다 @50%
```

### 칸의 배경과 테두리

영역(`rows`, `cols`, `md`, `image`)에도 `fill`, `border`, `padding`을 적을 수 있습니다. 배경은 내용이 아니라 칸 전체에 깔립니다.

```mdv
cols
  md {fill: lightyellow, padding: 12}
    배경이 있는 칸
  md {border: solid, padding: 12}
    테두리가 있는 칸
  md {fill: navy, padding: 12}
    어두운 칸에서는 글자가 밝아집니다
```

### 스타일: 같은 모양을 한 번만 적기

`style 이름 {속성}`으로 속성 묶음에 이름을 붙이고, 오브젝트에 `.이름`으로 씁니다. 스타일은 그 블록 안에서만 통합니다. 문서 전체에서 쓰려면 설정 블록에 정의합니다(10절).

```mdv
style note {fill: lightyellow, border: dashed}
cols
  box .note 메모 하나
  box .note 메모 둘
  box 보통 상자
```

- 속성이 많으면 `style 이름` 아래에 한 줄씩 들여써도 됩니다.
- 오브젝트에 직접 적은 속성이 스타일보다 먼저입니다. `.a .b`처럼 여럿을 쓰면 뒤의 것이 먼저입니다.
- `#이름`과 함께 쓸 수 있습니다. `box #api .note 주문`.
- 정의하지 않은 `.이름`은 스타일이 아니라 글자로 봅니다.

부모에 `each: 이름`을 직접 적으면 바로 아래 자식 모두에 그 스타일이 적용됩니다. 스타일 정의 안에 적은 `each`는 적용되지 않습니다.

```mdv
style head {fill: navy}
style key
  fill: lightgray
  align: left
rows {border: solid, divider: solid, gap: 0}
  cols {each: head}
    text 항목 @30%
    text 목표
    text 현재
  cols
    text .key 응답 시간 @30%
    text 0.5초 이내
    text 0.42초
  cols
    text .key 가용성 @30%
    text 99.9%
    text 99.7%
```

### 표 모양

칸에 Markdown이나 그림이 많은 표는 바깥 테두리(`border`), 경계선(`divider`), `gap: 0`을 함께 적어 그립니다. 글자가 든 표는 아래의 `table`이 더 짧습니다.

```mdv
rows {border: solid, divider: solid, gap: 0}
  cols
    text 항목 @25% {fill: lightgray}
    text 내용 {fill: lightgray}
  cols
    text 기한 @25%
    md {padding: 8 12}
      **3주**, 1인 개발
  cols
    text 위험 @25% {fill: lightred}
    md {padding: 8 12, fill: lightyellow}
      - 범위 대비 기한
      - 간헐적 확인
```

### 표: table

글자가 든 표는 `table` 아래에 한 줄에 한 행을 적습니다. 칸은 `|`로 나누고, 줄은 `|`로 시작합니다.

```mdv
table {head: 1, widths: 30% * *}
  | 항목      | 목표       | 현재   |
  | 응답 시간 | 0.5초 이내 | 0.42초 |
  | 오류율    | 0.1% 이하  | 0.08%  |
```

| 적는 것 | 뜻 |
|---|---|
| `widths: 30% * *` | 열의 폭. `%`와 `*`(남는 폭을 고르게 나눔)를 열 순서대로 |
| `head: 1` | 위에서 한 행을 머리로 (굵은 글자, 연한 배경). `side: 1`은 왼쪽 한 열 |
| `head-style: 이름` | 머리의 기본 꾸밈 대신 그 스타일을 씀 |
| `aligns: left center right` | 열마다의 글자 정렬. `align`은 모든 칸 |
| `padding`, `divider`, `stroke`, `font-size` | 칸의 여백, 칸 사이 선, 선의 색, 글자 크기 |
| 칸의 맨 앞 `.이름` | 그 칸에 스타일 |
| `\|`, `\n` | 글자 `|`, 칸 안의 줄바꿈 |

칸을 합치려면 칸의 내용으로 `<`(왼쪽 칸과 합침)나 `^`(위 칸과 합침)를 적습니다.

```mdv
style warn {fill: lightred}
table {head: 2, side: 1, widths: 20% * * * *}
  | 구분 | 1분기 | <    | 2분기 | <         |
  | ^    | 목표  | 실적 | 목표  | 실적      |
  | 매출 | 100   | 104  | 120   | .warn 97  |
```

칸에 글자가 아닌 것을 넣으려면 칸에 `$이름`을 적고, 표 아래에 `이름: 오브젝트`를 적습니다.

```mdv
table {head: 1, widths: 35% *}
  | 화면  | 설명  |
  | $그림 | $글   |
  그림: round 로그인 {fill: lightblue}
  글: md
    **로그인 화면**
    - 계정을 확인한다
    - 실패하면 다시 묻는다
```

- 실제 화면 파일을 넣으려면 위 예제의 그림 줄을 `그림: image ./fig-a.png`로 바꾸고 문서 옆에 해당 파일을 두세요.
- 표는 `rows`, `cols`, `text`로 풀려서 그려집니다. 그래서 색, 선, 크기의 규칙이 다른 칸과 같습니다.
- 합친 칸은 가로줄이나 세로줄로 끝까지 가를 수 있는 모양이어야 합니다. 그렇지 않으면 합치기를 무시하고 알립니다(MDV2011).
- 아래에 `이름: 오브젝트`가 없는 `$이름` 칸은 보통의 채울 자리입니다(10절).

### 열 폭을 한 번만 적기: widths

`rows`와 `cols`로 그린 표에서도 열 폭을 한 번만 적을 수 있습니다. `rows`에 적으면 그 아래의 `cols`마다 적용됩니다.

```mdv
rows {widths: 25% *, border: solid, divider: solid, gap: 0}
  cols
    text 기한
    text 3주
  cols
    text 인원
    text 1인 개발
```

### 블록 전체의 배경: background

```mdv
background: navy
title: 배경색이 있는 블록
cols
  round #a 요청
  round #b 처리
  round #c 응답 {fill: lightyellow}
a -> b
b -> c
```

`background`는 블록 전체의 배경이고, 블록 맨 위의 `fill`은 도형들의 기본 채움색입니다.

## 9. 연결선

| 기호 | 뜻 |
|---|---|
| `a -> b` | a에서 b로 가는 화살표 |
| `a -- b` | 화살표 없는 선 |
| `a <-> b` | 양쪽 화살표 |

연결 줄은 들여쓰지 않고 맨 바깥에 적습니다. 라벨은 ` : ` 뒤에 적습니다. 선은 직선이며 도형의 가장자리에서 가장자리로 잇습니다.

```mdv
title: 요청 처리 흐름
cols
  round #user 사용자
  group #server 서버
    box #auth 인증
    box #order 주문 처리
  circle #db DB
user -> auth
auth -> order
order -> db : 저장
```

```mdv
cols {gap: 60}
  box #a 가
  box #b 나
  box #c 다
a -- b : 선
b <-> c : 양쪽
```

## 10. 양식: 모양과 내용을 따로 적기

### 한 블록 안에서

모양에는 `$이름`을 두고, `---` 아래에 값을 적습니다.

```mdv
cols
  box $제목 @60% {fill: lightblue}
  box $날짜
---
제목: 주간 회의
날짜: 2026-12-10
```

- 자리는 내용 전체가 `$이름` 하나일 때만 자리입니다. `가격 $100`이나 수식의 `$`는 글자 그대로 둡니다.
- 값이 여러 줄이면 `"""`로 감쌉니다.

### 여러 블록에서 같은 양식 쓰기

정의 블록은 첫 줄이 `define 이름`입니다. 정의 블록도 `$이름`이 보이는 채로 그려지므로 양식의 모양을 확인할 수 있습니다.

```mdv
define 회의록
rows
  cols
    box $제목 @70% {fill: lightblue}
    box $날짜
  cols
    box 참석자 @20% {fill: lightgray}
    box $참석자
  md $내용
```

사용 블록은 첫 줄이 `use 이름`이고 그 아래에 값만 적습니다. 정의는 같은 문서 안에 있으면 되고, 사용 블록의 앞이든 뒤든 상관없습니다.

```mdv
use 회의록
제목: 주간 회의
날짜: 2026-12-10
참석자: 김, 이, 박
내용:
  """
  **결정 사항**
  - 배치 규칙은 모으기를 기본으로 한다
  - 다음 확인은 `단계 6` 뒤에 한다
  """
```

### 블록 안에서 조각을 되풀이하기

블록 안의 한 조각을 여러 번 쓰려면, 들여쓰지 않은 `define 이름` 아래에 조각을 들여써서 적고 `use 이름`으로 씁니다. 값은 `use` 줄 아래에 들여써서 적습니다.

```mdv
define 카드
  box {fill: lightyellow}
    text $제목 {font-weight: bold}
    text $설명

cols
  use 카드 #login
    제목: 로그인
    설명: 계정을 확인한다
  use 카드 #order
    제목: 주문
    설명: 재고를 확인한다
  use 카드 #pay {fill: lightblue}
    제목: 결제
    설명: 카드사에 요청한다
login -> order
order -> pay
```

- `define 이름` 아래가 들여쓰여 있으면 블록 안의 조각이고, 아니면 정의 블록입니다.
- `use` 줄에는 `use 이름 #이름 @크기 {속성}` 순서로 적습니다. 이름, 크기, 속성은 조각의 맨 위 오브젝트가 갖습니다.
- `use` 줄 아래의 `이름: 값`은 속성이 아니라 값입니다. 여러 줄이면 `"""`로 감쌉니다.
- 값을 주지 않은 `$이름`은 블록의 값(`---` 아래)이 채웁니다.
- 같은 블록에 그 이름의 조각이 없으면 문서의 정의 블록을 조각으로 씁니다.
- 조각 안에서 다른 조각을 쓸 수 있고, `이름: $이름`으로 값을 넘깁니다. 자기 자신에게 돌아오는 조각은 오류입니다(MDV4021).
- 조각 안쪽 오브젝트의 `#이름`은 바깥에서 가리킬 수 없습니다. 연결 줄은 조각 안에 적지 않고 블록 맨 바깥에 적습니다.

### 같은 조각을 여러 줄로 채우는 `repeat`

제목과 설명을 한 번씩만 적고, 카드 한 장을 한 행으로 채웁니다. 두 카드 사이에 별도 영역이 생기지 않으므로 `cols`나 `rows`의 다른 자식과 함께 놓입니다.

```mdv
style 기본 {fill: lightblue}
style 주목 {fill: lightyellow}
define 절차
  box
    text $제목 {font-weight: bold}
    text $설명
cols
  repeat 절차 .기본
    | # | . | 제목 | 설명 |
    | a |   | 주문 | 상품 선택 |
    | b | 주목 | 결제 | 카드\|계좌 |
    | c |   | 배송 | 발송\n완료 |
a -> b
b -> c
```

- 첫 행에 값 이름을 적습니다. 이름이 필요 없으면 `#` 열을, 행마다 스타일을 바꾸지 않으면 `.` 열을 빼세요. 스타일 이름은 공백으로 나누며, 행의 스타일이 공통 스타일보다 우선합니다. `repeat 절차 .기본 @auto`처럼 크기도 함께 정할 수 있습니다.
- 빈칸은 빈 값으로 채웁니다. 열을 통째로 빼면 `---` 아래의 값 등으로 채울 수 있습니다.
- 칸 안에 `\|`를 적으면 세로줄이, `\n`을 적으면 줄바꿈이 들어갑니다. `<`와 `^`는 칸을 합치지 않고 그대로 표시합니다.

한 칸에 여러 줄 Markdown을 넣으려면 조각에 `md $본문`을 두고 그 칸에 `$검수내용`처럼 값 이름만 적으세요. `---` 아래에 `검수내용: """`로 시작해 내용을 적고 `"""`로 닫습니다. 한 행 전체를 따로 쓰려면 같은 깊이의 두 `repeat` 사이에 `use`를 넣을 수 있습니다. [플레이그라운드](playground.html)의 예제 목록에서 **주문 처리 ②**와 **주문 처리 ③**을 비교해 보세요.

### 정의 블록 숨기기: hide

정의 블록은 기본으로 보입니다. 양식이 완성되어 문서에서 보일 필요가 없으면 `hide: yes`를 적습니다. 읽기 화면과 변환본에는 사용 블록만 그려집니다. Obsidian의 Live Preview에서는 상태 표시줄의 **MDV**로 숨긴 블록의 위치를 표시할 수 있습니다. 정의에 오류가 있을 때는 숨기지 않고 경고와 함께 보여 줍니다. 설정 블록(`config`)도 같은 방법으로 숨깁니다.

```mdv
define 명함
hide: yes
cols
  circle $이름
  md $소개
```

```mdv
use 명함
이름: 김
소개: 위의 정의 블록은 **숨겨져** 있습니다.
```

### 문서 설정: config

문서의 모든 블록에 같은 기본값과 스타일을 쓰려면 설정 블록을 하나 둡니다. 첫 줄이 `config`이고, 아래에 `키: 값` 줄과 스타일 정의를 적습니다. 설정 블록은 그림이 없어 코드 블록 그대로 보입니다. 보이지 않게 하려면 `hide: yes`를 적습니다.

```
config
font-size: 13
gap: 12
fill: lightyellow
style head {fill: navy}
style key
  fill: lightgray
  align: left
```

- 적을 수 있는 키: `font-size`, `gap`, `padding`, `fill`, `stroke`, `border`, `color`, `overflow`, `align`, `divider`, `arrange`, `background`.
- 우선순위는 엔진 기본값 < 설정 블록 < 블록 맨 위의 속성 < 오브젝트의 속성입니다.
- 설정 블록의 스타일은 문서의 모든 블록에서 `.이름`과 `each: 이름`으로 씁니다. 블록 안에서 같은 이름을 다시 정의하면 그 블록에서는 블록의 것을 씁니다.
- 문서에 하나만 둡니다. 둘째부터는 경고하고 쓰지 않습니다. 위치는 어디든 상관없습니다.
- 단독 파일(`.mdv`)에는 문서가 없으므로 같은 값을 파일 맨 위의 속성과 `style`로 적습니다.

플레이그라운드에서 시험하려면 ` ```mdv ` 울타리가 있는 Markdown 문서로 적습니다.

## 11. 진단 읽기

틀린 줄이 있어도 나머지는 그립니다. 도구가 낸 진단은 그림 아래의 상자에 고정폭 글자로 나옵니다. 그림의 일부가 아닙니다.

- **경고**(노란 띠): 그림은 그려졌습니다. 해당 줄을 무시했거나 기본값을 썼습니다.
- **오류**(붉은 띠): 구조를 알 수 없어 그리지 못했습니다. 원본 코드를 그대로 보여 줍니다.

한 줄의 형식은 `등급 번호 (줄 N): 내용`입니다. 줄 번호는 문서 기준입니다.

속성 형식이 틀리면 그 종류에서 쓸 수 있는 속성을 제안합니다. 예를 들어 `circle {widths:100}`에는 `width: 100`을 제안합니다. 묶음에 적용할 수 있는 스타일에서는 `style s {widths:30% *}`처럼 공백만 빠졌다면 `widths: 30% *`를 제안합니다.

연결선, 조각, 문서 정의, 스타일 이름을 잘못 썼을 때도 가까운 이름을 알려 줍니다. 후보가 256개를 넘으면 이름 힌트를 생략합니다. 한 블록에서 연결선, 조각과 문서 정의, 스타일은 각각 이름을 최대 1만 회 비교합니다. 여러 정의를 펼칠 때도 조각과 문서 정의의 비교 횟수는 합산합니다. 한도에 도달해도 오류가 난 줄은 모두 알려 줍니다.

종류나 속성, 색 이름, 선택할 수 있는 값에 오타가 있으면 진단 끝에 가까운 표기를 제안합니다. 아래 예제의 `bx`에는 `힌트: "box"`가 붙습니다. `skyish`처럼 비슷한 후보가 없거나 가장 가까운 후보가 여럿이면 힌트를 생략합니다. 원문은 그대로 두므로 제안이 맞으면 직접 고치세요.

```mdv 경고예제
cols
  box #a 요청
  bx #b 처리
  box #c 응답 {fill: skyish}
a -> b
```

| 번호 | 내용 | 원인 |
|---|---|---|
| MDV1001 | 알 수 없는 종류 | 종류 이름이 틀렸습니다. 그 줄과 하위 줄을 무시합니다 |
| MDV1004 | 닫는 `"""` 가 없음 (오류) | 여러 줄 글자를 닫지 않았습니다 |
| MDV2003 | 속성 값 오류 | 색 이름, 숫자, 고르는 값이 틀렸습니다. 기본값을 씁니다 |
| MDV2005 | 알 수 없는 속성 | 속성 이름이 틀렸습니다 |
| MDV2013 | 반복 머리행 오류 | 열 이름을 빠짐없이 한 번씩 적으세요. 이 묶음을 건너뜁니다 |
| MDV2014 | 반복할 내용이 없음 | 머리행 아래에 값 행을 추가하세요 |
| MDV2015 | 반복 행의 칸 수 오류 | 머리행과 칸 수가 다른 행만 건너뜁니다 |
| MDV2016 | 연결 이름 오류 | `repeat` 줄의 `#이름`이나 `{id: 이름}`을 빼고 `#` 열에 행마다 공백이나 `#` 없이 이름을 적으세요 |
| MDV3005 | 자동 칸을 줄임 | 고정 크기나 간격을 줄여 공간을 확보하세요 |
| MDV3002 | 높이의 비율 지정에는 ratio 가 필요함 | `rows` 안의 `@N%`는 `ratio`가 있는 블록에서만 씁니다 |
| MDV3004 | 자식 크기의 합이 초과함 | `@크기`의 합이 100%를 넘습니다 |
| MDV4002 | 연결선의 대상을 찾을 수 없음 | `#이름`을 붙이지 않았거나 이름이 틀렸습니다 |
| MDV4004 | 대응하는 값이 없음 | `$이름`에 해당하는 값을 적지 않았습니다 |
| MDV4011 | 스타일을 찾을 수 없음 | `each`에 적은 스타일 이름이 틀렸습니다 |
| MDV2010 | 표의 행마다 칸 수가 다름 | 모자란 칸은 비워서 그립니다 |
| MDV2011 | 칸을 합칠 수 없음 | `<`가 첫 열에, `^`가 첫 행에 있거나, 줄로 나눌 수 없는 모양입니다 |
| MDV4020 | 조각을 찾을 수 없음 | `use`의 이름이 이 블록에도 문서의 정의에도 없습니다 |
| MDV4021 | 조각이 자기 자신을 참조함 | 조각 안에서 자신을 다시 쓰고 있습니다 |
| MDV4022 | 조각 안의 연결 줄 | 연결은 블록 맨 바깥에 적습니다 |
| MDV5005 | 이미지를 불러올 수 없음 | 경로의 이미지를 불러오지 못했습니다. 미리보기에서도, 이미지 파일로 만들 때도 납니다 |
| MDV5006 | 웹 주소의 이미지는 포함하지 않음 | 이미지 파일에는 로컬 파일만 들어갑니다 |

번호의 앞자리는 분류입니다. 1xxx 구문, 2xxx 속성과 값, 3xxx 배치, 4xxx 이름·정의·스타일, 5xxx 실행 환경, 9xxx 내부 오류.

### 블록 안에서 문법 보기: /help

블록의 내용을 `/help` 한 줄로 적으면 그 자리에 간추린 문법과 종류별 예제가 나옵니다.

```mdv
/help
```

## 12. 종합 예제: 한 장 요약

앞의 것들을 한 블록에 모은 예입니다. 16:9 고정 화면을 위아래로 나누고, 위에는 구조 그림과 설명을, 아래에는 표를 둡니다.

```mdv
title: 주문 서비스 한 장 요약
ratio: 16:9
style head {fill: navy}
style key {fill: lightgray}
style ok {fill: lightgreen}
style bad {fill: lightred}
rows {gap: 14}
  cols @60%
    group 구조 @60%
      cols {gap: 44}
        rows
          round #web 웹
          round #app 앱
        box #api 주문 API {fill: lightblue, width: 110, height: 64}
        rows
          circle #db DB
          box #mq 메시지 큐 {border: dashed}
    md {padding: 6 14, fill: lightyellow}
      ### 핵심 결정
      - 주문은 **API 하나**로만 받는다
      - 알림은 큐로 넘기고 `0.5초` 안에 응답한다
      - 읽기는 캐시, 쓰기는 DB
  rows {border: solid, divider: solid, gap: 0}
    cols {each: head}
      text 항목 @24%
      text 목표
      text 현재
      text 상태 @16%
    cols
      text .key 응답 시간 @24%
      text 0.5초 이내
      text 0.42초
      text .ok 달성 @16%
    cols
      text .key 가용성 @24%
      text 99.9%
      text 99.7%
      text .bad 미달 @16%
    cols
      text .key 배포 주기 @24%
      text 주 1회
      text 주 2회
      text .ok 달성 @16%
web -> api
app -> api
api -> db : 저장
api -> mq : 알림
```

쓰인 것을 위에서부터 보면 이렇습니다.

| 줄 | 쓰인 것 |
|---|---|
| `title`, `ratio: 16:9` | 제목과 고정 화면 (3절) |
| `rows` 안의 `cols @60%` | 화면 높이의 60%를 위쪽에 (3절) |
| `group 구조 @60%` | 묶음 안에 도형을 모아 놓기. 안쪽 `cols`와 `rows`로 세 줄 (4절) |
| `md {padding, fill}` | 배경이 있는 Markdown 칸 (5절, 8절) |
| `style head {…}`, `cols {each: head}`, `.key` | 스타일을 한 번 정의해 머리 줄 전체와 칸에 쓰기 (8절) |
| `rows {border, divider, gap: 0}` | 표 모양 (8절) |
| `web -> api`, `api -> db : 저장` | 묶음 안의 도형끼리 잇기 (9절) |

## 13. 한눈에 보기

```
// 블록 전체
title: 제목
ratio: 16:9
background: 색
gap: 12                 // 블록 전체의 기본

// 놓기
rows / cols             // 위아래 / 좌우
  종류 #이름 내용 @크기 {속성}

// 도형
box  round  group  circle  diamond  text

// 내용
md                      // 아래에 들여쓴 Markdown
table {head: 1}         // 아래에 | 칸 | 칸 |   합치기: < ^
image 경로

// 속성
width height padding gap font-size font-weight align overflow
size: auto              // @auto와 같은 내용 크기
widths: 30% * *         // 열 폭을 한 번에 (rows, cols, table)
fill stroke border color
arrange: pack | split
divider: solid | dashed | dotted | none

// 연결
a -> b    a -- b    a <-> b : 라벨

// 스타일
style 이름 {속성}       // 정의
종류 .이름 내용          // 쓰기
each: 이름              // 자식 모두에

// 양식
repeat 이름             // 아래에 | # | . | 값이름 | 과 값 행
$이름                   // 채울 자리
---                     // 아래는 이름: 값
define 이름 / use 이름
define 이름 (아래 들여씀) / use 이름 (아래에 이름: 값)   // 블록 안의 조각
config                  // 문서 전체의 기본 속성과 스타일
/help                   // 블록 안에서 문법 보기
hide: yes                // 정의 블록, 설정 블록 숨기기 (기본은 보임)
```
