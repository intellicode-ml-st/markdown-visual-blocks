# 기준 예제 세 개

확인 지점 2에서 "작성하기 쉬운가"를 판정할 때 쓰는 문서다.

## 1. 개념 도식: 요청 처리 흐름

```mdv
title: 요청 처리 흐름
cols
  round #user 사용자
  group #server 서버
    box #auth 인증
    box #order 주문 처리
  circle #db DB
#user -> #auth
#auth -> #order
#order -> #db : 저장
```

## 2. 화면 분할: 그림 세 장

```mdv
ratio: 16:9
rows
  text 3분기 실험 결과 @15%
  cols
    image ./fig-a.png @50%
    rows
      image ./fig-b.png
      image ./fig-c.png
```

## 3. 양식: 회의록

정의 블록. 양식의 모양만 정한다.

```mdv
define 회의록
hide: no
rows
  cols
    box $제목 @70% {fill: lightblue}
    box $날짜
  cols
    box 참석자 @20% {fill: lightgray}
    box $참석자
  md $내용
```

사용 블록 하나.

```mdv
use 회의록
$제목 = 주간 회의
$날짜 = 2026-12-10
$참석자 = 김, 이, 박
$내용 =
  """
  ## 결정 사항
  - 배치 규칙은 **모으기**를 기본으로 한다
  - 다음 확인은 `단계 6` 뒤에 한다
  """
```

사용 블록 둘.

```mdv
use 회의록
$제목 = 설계 검토
$날짜 = 2026-12-17
$참석자 = 김, 최
$내용 =
  """
  1. 연결선의 꺾임은 MVP 뒤로 미룬다
  2. 수식도 그대로 쓴다: $E = mc^2$
  """
```

## 4. 칸의 경계, 빈틈, 배경

경계선을 보이고(`divider`), 칸을 붙이고(`gap: 0`), 특정 칸에 배경색을 넣는다(`fill`).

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

경계선만 점선으로, 칸 사이는 띄운 채로.

```mdv
cols {divider: dashed}
  md
    ### 왼쪽
    경계선은 간격의 한가운데에 놓인다.
  md
    ### 가운데
    `divider: none`으로 끈다.
  md {fill: navy, padding: 12}
    ### 오른쪽
    어두운 배경에서는 글자가 밝아진다.
```

블록 전체의 배경색.

```mdv
background: navy
title: 배경색이 있는 블록
cols
  round #a 요청
  round #b 처리
  round #c 응답 {fill: lightyellow}
#a -> #b
#b -> #c
```
