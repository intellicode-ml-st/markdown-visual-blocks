# 예제

문서 10개입니다. 문서마다 **원문**과 **변환본**이 짝으로 있습니다. GitHub에서 둘을 번갈아 열어 보면 무엇이 어떻게 바뀌는지 보입니다.

| 파일 | 무엇인가 |
|---|---|
| `NN-이름.md` | 원문. GitHub에서는 `mdv` 블록이 코드 블록으로 보입니다. 도구가 없는 곳에서 보이는 모습이 이것입니다 |
| `NN-이름_converted.md` | 변환본. 블록 자리가 그림으로 바뀌어 있어 GitHub에서도 그림으로 보입니다 |
| `NN-이름_inline.md` | 시험용. 블록 자리에 그림(SVG)을 파일 참조가 아니라 HTML로 그대로 넣은 것. GitHub이 이것을 어떻게 보여 주는지 보려고 둡니다 |
| `images/NN-이름-N.svg` | 블록 하나하나의 그림. VS Code의 변환으로 그린 것에서 뽑았습니다 |
| `assets/` | 예제가 쓰는 이미지 |

직접 그려 보려면 원문을 VS Code나 Obsidian에서 열어 미리보기를 봅니다. 설치는 [저장소의 README](../README.md)에 있습니다.

## 목록

| 예제 | 내용 |
|---|---|
| [01. 흐름도](#01-흐름도) | 상자를 나란히 놓고 화살표로 잇습니다. 이름(`#이름`)을 붙인 것끼리 `->`로 연결합니다. |
| [02. 도형과 색](#02-도형과-색) | 도형의 종류와 색, 테두리입니다. 같은 꾸밈을 여러 번 쓸 때는 `style`로 이름을 붙입니다. |
| [03. 화면 나누기](#03-화면-나누기) | `cols`는 옆으로, `rows`는 아래로 나눕니다. 칸 안에 `md`를 두면 그 아래에 보통의 Markdown을 적습니다. |
| [04. 그림과 설명 나란히](#04-그림과-설명-나란히) | `image`로 그림을 놓고 옆에 설명을 적습니다. Markdown만으로는 그림 옆에 글을 놓을 수 없습니다. |
| [05. 표](#05-표) | `table` 아래에 한 줄에 한 행을 적습니다. Markdown 표로는 못 하는 칸 합치기와 칸의 색을 씁니다. |
| [06. 표 안에 그림과 목록 넣기](#06-표-안에-그림과-목록-넣기) | 칸에 `$이름`을 적고 표 아래에 `이름: 오브젝트`를 적으면, 그 칸에 글자 대신 그림이나 Markdown이 들어갑니다. |
| [07. 양식 재사용](#07-양식-재사용) | 모양을 한 번 정의하고 내용만 바꿔 여러 번 씁니다. 정의 블록은 첫 줄이 `define 이름`, 사용 블록은 첫 줄이 `use 이름`입니다. |
| [08. 조각 되풀이](#08-조각-되풀이) | 한 블록 안에서 같은 모양을 여러 번 놓습니다. `define 이름` 아래에 들여써서 조각을 만들고, `use 이름`으로 놓습니다. |
| [09. 문서 설정](#09-문서-설정) | 문서의 모든 블록에 깔리는 기본값과 스타일을 한곳에 적습니다. 첫 줄이 `config`인 블록입니다. |
| [10. 한 장 요약](#10-한-장-요약) | 앞의 것들을 한 블록에 모았습니다. 도식, 글, 표가 한 화면에 들어갑니다. `ratio: 16:9`로 화면의 비율을 고정했습니다. |

> 그림은 변환할 때의 색(흰 배경)으로 고정되어 있습니다. 미리보기에서는 쓰는 테마의 색을 따릅니다.

## 01. 흐름도

상자를 나란히 놓고 화살표로 잇습니다. 이름(`#이름`)을 붙인 것끼리 `->`로 연결합니다.

원문: [`01-flow.md`](01-flow.md) · 변환본: [`01-flow_converted.md`](01-flow_converted.md)

### 가장 짧은 모양

```text
cols
  box #a 요청
  box #b 처리
  box #c 응답
a -> b
b -> c
```

![01. 흐름도: 가장 짧은 모양](images/01-flow-1.svg)

### 묶음과 선의 글자

```text
title: 주문 처리 흐름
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

![01. 흐름도: 묶음과 선의 글자](images/01-flow-2.svg)

### 선의 종류

```text
cols {gap: 60}
  box #a 가
  box #b 나
  box #c 다
a -- b : 선
b <-> c : 양쪽
```

![01. 흐름도: 선의 종류](images/01-flow-3.svg)

## 02. 도형과 색

도형의 종류와 색, 테두리입니다. 같은 꾸밈을 여러 번 쓸 때는 `style`로 이름을 붙입니다.

원문: [`02-shapes.md`](02-shapes.md) · 변환본: [`02-shapes_converted.md`](02-shapes_converted.md)

### 도형의 종류

```text
cols
  box 사각형
  round 둥근 사각형
  circle 원
  diamond 마름모
  text 글자만
```

![02. 도형과 색: 도형의 종류](images/02-shapes-1.svg)

### 색과 테두리

```text
cols
  box 이름으로 {fill: lightblue}
  box 코드로 {fill: #fde8c8, stroke: #c0392b}
  box 점선 {border: dashed}
  box 어두운 색 {fill: navy}
  box 글자색 {color: red}
```

![02. 도형과 색: 색과 테두리](images/02-shapes-2.svg)

### 스타일에 이름 붙이기

```text
style done {fill: lightgreen}
style todo {fill: lightyellow, border: dashed}
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

![02. 도형과 색: 스타일에 이름 붙이기](images/02-shapes-3.svg)

## 03. 화면 나누기

`cols`는 옆으로, `rows`는 아래로 나눕니다. 칸 안에 `md`를 두면 그 아래에 보통의 Markdown을 적습니다.

원문: [`03-layout.md`](03-layout.md) · 변환본: [`03-layout_converted.md`](03-layout_converted.md)

### 두 단

```text
cols {divider: dashed}
  md
    ### 문제
    - 문서마다 양식이 다르다
    - 그림의 원본이 따로 돈다
  md
    ### 해결
    - 양식을 **한 번** 정의한다
    - 그림을 문서 안에 `글자`로 적는다
```

![03. 화면 나누기: 두 단](images/03-layout-1.svg)

### 크기 정하기

```text
cols
  box 메뉴 @20% {fill: lightgray}
  rows
    box 머리말 {fill: lightblue}
    md {padding: 12, border: solid}
      본문 자리입니다.
      여기에는 **Markdown**을 그대로 씁니다.
```

![03. 화면 나누기: 크기 정하기](images/03-layout-2.svg)

### 칸에 배경 넣기

```text
cols
  md {fill: lightyellow, padding: 12}
    **주의**
    배경이 있는 칸
  md {border: solid, padding: 12}
    **참고**
    테두리가 있는 칸
  md {fill: navy, padding: 12}
    **강조**
    어두운 칸의 글자는 밝아집니다
```

![03. 화면 나누기: 칸에 배경 넣기](images/03-layout-3.svg)

## 04. 그림과 설명 나란히

`image`로 그림을 놓고 옆에 설명을 적습니다. Markdown만으로는 그림 옆에 글을 놓을 수 없습니다.

원문: [`04-image-text.md`](04-image-text.md) · 변환본: [`04-image-text_converted.md`](04-image-text_converted.md)

### 그림 하나와 설명

```text
cols
  image ./assets/fig-a.png @40%
  md
    ### 실험 조건
    - 온도 **25도**
    - 반복 `3회`
    - 측정 간격 10분
```

![04. 그림과 설명 나란히: 그림 하나와 설명](images/04-image-text-1.svg)

### 그림 여러 장

```text
title: 단계별 결과
cols
  rows
    image ./assets/fig-a.png
    text 1단계
  rows
    image ./assets/fig-b.png
    text 2단계
  rows
    image ./assets/fig-c.png
    text 3단계
```

![04. 그림과 설명 나란히: 그림 여러 장](images/04-image-text-2.svg)

## 05. 표

`table` 아래에 한 줄에 한 행을 적습니다. Markdown 표로는 못 하는 칸 합치기와 칸의 색을 씁니다.

원문: [`05-table.md`](05-table.md) · 변환본: [`05-table_converted.md`](05-table_converted.md)

### 머리 행과 열의 폭

```text
table {head: 1, widths: 30% * *}
  | 항목      | 목표       | 현재   |
  | 응답 시간 | 0.5초 이내 | 0.42초 |
  | 오류율    | 0.1% 이하  | 0.08%  |
  | 가용성    | 99.9%      | 99.7%  |
```

![05. 표: 머리 행과 열의 폭](images/05-table-1.svg)

### 칸 합치기와 칸의 색

```text
style warn {fill: lightred}
style good {fill: lightgreen}
table {head: 2, side: 1, widths: 20% * * * *}
  | 구분 | 1분기 | <         | 2분기 | <        |
  | ^    | 목표  | 실적      | 목표  | 실적     |
  | 매출 | 100   | .good 104 | 120   | .warn 97 |
  | 이익 | 20    | .good 23  | 25    | .good 26 |
```

![05. 표: 칸 합치기와 칸의 색](images/05-table-2.svg)

### 열마다 정렬

```text
table {head: 1, aligns: left center right, widths: 50% * *}
  | 품목       | 수량 | 금액    |
  | 서버 증설  | 2    | 480만원 |
  | 라이선스   | 10   | 120만원 |
  | 교육       | 1    | 60만원  |
```

![05. 표: 열마다 정렬](images/05-table-3.svg)

## 06. 표 안에 그림과 목록 넣기

칸에 `$이름`을 적고 표 아래에 `이름: 오브젝트`를 적으면, 그 칸에 글자 대신 그림이나 Markdown이 들어갑니다.

원문: [`06-table-rich.md`](06-table-rich.md) · 변환본: [`06-table-rich_converted.md`](06-table-rich_converted.md)

### 화면 설명서

```text
table {head: 1, widths: 35% *}
  | 화면    | 설명    |
  | $그림1  | $글1    |
  | $그림2  | $글2    |
  그림1: image ./assets/fig-a.png
  글1: md
    **로그인 화면**
    - 계정을 확인한다
    - 실패하면 다시 묻는다
  그림2: image ./assets/fig-b.png
  글2: md
    **주문 화면**
    - 재고를 확인한다
    - 결제로 넘긴다
```

![06. 표 안에 그림과 목록 넣기: 화면 설명서](images/06-table-rich-1.svg)

### 표 안의 도식

```text
table {head: 1, widths: 25% *}
  | 단계 | 흐름  |
  | 접수 | $접수 |
  | 처리 | $처리 |
  접수: cols
    round 요청
    round 확인
  처리: cols
    round 배정
    round 작업
    round 완료
```

![06. 표 안에 그림과 목록 넣기: 표 안의 도식](images/06-table-rich-2.svg)

## 07. 양식 재사용

모양을 한 번 정의하고 내용만 바꿔 여러 번 씁니다. 정의 블록은 첫 줄이 `define 이름`, 사용 블록은 첫 줄이 `use 이름`입니다.

원문: [`07-form.md`](07-form.md) · 변환본: [`07-form_converted.md`](07-form_converted.md)

### 양식 정의

```text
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

![07. 양식 재사용: 양식 정의](images/07-form-1.svg)

### 양식 쓰기

```text
use 회의록
제목: 주간 회의
날짜: 2026-12-10
참석자: 김, 이, 박
내용:
  """
  **결정 사항**
  - 배포는 금요일에 한다
  - 다음 회의는 `12월 17일`
  """
```

![07. 양식 재사용: 양식 쓰기](images/07-form-2.svg)



```text
use 회의록
제목: 장애 회고
날짜: 2026-12-11
참석자: 김, 최
내용:
  """
  **원인**
  - 설정 값이 빠진 채 배포됐다

  **대책**
  - 배포 전 점검 항목에 넣는다
  """
```

![07. 양식 재사용: ](images/07-form-3.svg)

## 08. 조각 되풀이

한 블록 안에서 같은 모양을 여러 번 놓습니다. `define 이름` 아래에 들여써서 조각을 만들고, `use 이름`으로 놓습니다.

원문: [`08-parts.md`](08-parts.md) · 변환본: [`08-parts_converted.md`](08-parts_converted.md)

### 카드 세 장

```text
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

![08. 조각 되풀이: 카드 세 장](images/08-parts-1.svg)

### 한 블록 안에서 모양과 내용 나누기

```text
cols
  box $제목 @60% {fill: lightblue}
  box $날짜
---
제목: 주간 회의
날짜: 2026-12-10
```

![08. 조각 되풀이: 한 블록 안에서 모양과 내용 나누기](images/08-parts-2.svg)

## 09. 문서 설정

문서의 모든 블록에 깔리는 기본값과 스타일을 한곳에 적습니다. 첫 줄이 `config`인 블록입니다.

원문: [`09-config.md`](09-config.md) · 변환본: [`09-config_converted.md`](09-config_converted.md)

### 설정 블록

```text
config
fill: lightyellow
gap: 16
style key {fill: navy}
style note {fill: white, border: dashed}
```

설정 블록은 그림이 없습니다. 원문 그대로 보입니다.

### 설정을 따르는 블록

```text
cols
  box 기본을 따름
  box .key 강조
  box .note 메모
```

![09. 문서 설정: 설정을 따르는 블록](images/09-config-1.svg)



```text
title: 다른 블록에서도 같은 모양
cols
  round #a 수집
  round #b .key 분석
  round #c 보고
a -> b
b -> c
```

![09. 문서 설정: ](images/09-config-2.svg)

### 블록에서 덮어쓰기

```text
fill: lightblue
gap: 40
cols
  box 이 블록만
  box 파란색
```

![09. 문서 설정: 블록에서 덮어쓰기](images/09-config-3.svg)

## 10. 한 장 요약

앞의 것들을 한 블록에 모았습니다. 도식, 글, 표가 한 화면에 들어갑니다. `ratio: 16:9`로 화면의 비율을 고정했습니다.

원문: [`10-summary.md`](10-summary.md) · 변환본: [`10-summary_converted.md`](10-summary_converted.md)



```text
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

![10. 한 장 요약: ](images/10-summary-1.svg)
