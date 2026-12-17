# 08. 조각 되풀이

한 블록 안에서 같은 모양을 여러 번 놓습니다. `define 이름` 아래에 들여써서 조각을 만들고, `use 이름`으로 놓습니다.

## 카드 세 장

```mdv
define 카드
  box {fill: lightyellow}
    text $제목 {font-weight: bold}
    text $설명

cols
  use 카드 #login
    $제목 = 로그인
    $설명 = 계정을 확인한다
  use 카드 #order
    $제목 = 주문
    $설명 = 재고를 확인한다
  use 카드 #pay {fill: lightblue}
    $제목 = 결제
    $설명 = 카드사에 요청한다
#login -> #order
#order -> #pay
```

그려진 모습:

![08. 조각 되풀이 1](images/08-parts-1.svg)

조각에 붙인 이름(`#login`)으로 화살표를 잇고, 놓는 자리에서 속성을 덮어씁니다.

## 한 블록 안에서 모양과 내용 나누기

`---` 아래에 내용을 따로 적을 수도 있습니다.

```mdv
cols
  box $제목 @60% {fill: lightblue}
  box $날짜
---
$제목 = 주간 회의
$날짜 = 2026-12-10
```

그려진 모습:

![08. 조각 되풀이 2](images/08-parts-2.svg)
