# 표와 조각

글자가 든 표.

```mdv
table {head: 1, widths: 30% * *}
  | 항목      | 목표       | 현재   |
  | 응답 시간 | 0.5초 이내 | 0.42초 |
  | 오류율    | 0.1% 이하  | 0.08%  |
```

합친 칸과 칸의 스타일.

```mdv
style warn {fill: lightred}
table {head: 2, side: 1, widths: 20% * * * *}
  | 구분 | 1분기 | <    | 2분기 | <         |
  | ^    | 목표  | 실적 | 목표  | 실적      |
  | 매출 | 100   | 104  | 120   | .warn 97  |
  | 이익 | 12    | 15   | 18    | 16        |
```

칸에 그림과 Markdown 넣기.

```mdv
table {head: 1, widths: 35% *}
  | 화면  | 설명 |
  | $그림 | $글  |
  그림: image ./fig-a.png
  글: md
    **로그인 화면**
    - 계정을 확인한다
    - `실패`하면 다시 묻는다
```

블록 안의 조각.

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

문서의 정의 블록을 조각으로 쓰기.

```mdv
define 명함
cols
  circle $이름
  md $소개
```

```mdv
rows {gap: 8}
  use 명함
    이름: 김
    소개: **설계**를 맡는다
  use 명함
    이름: 이
    소개: **구현**을 맡는다
```
