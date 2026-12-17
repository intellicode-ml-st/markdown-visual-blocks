# 06. 표 안에 그림과 목록 넣기

칸에 `$이름`을 적고 표 아래에 `$이름 = 오브젝트`를 적으면, 그 칸에 글자 대신 그림이나 Markdown이 들어갑니다.

## 화면 설명서

```mdv
table {head: 1, widths: 35% *}
  | 화면    | 설명    |
  | $그림1  | $글1    |
  | $그림2  | $글2    |
  $그림1 = image ./assets/fig-a.png
  $글1 = md
    **로그인 화면**
    - 계정을 확인한다
    - 실패하면 다시 묻는다
  $그림2 = image ./assets/fig-b.png
  $글2 = md
    **주문 화면**
    - 재고를 확인한다
    - 결제로 넘긴다
```

그려진 모습:

![06. 표 안에 그림과 목록 넣기 1](images/06-table-rich-1.svg)

## 표 안의 도식

```mdv
table {head: 1, widths: 25% *}
  | 단계 | 흐름  |
  | 접수 | $접수 |
  | 처리 | $처리 |
  $접수 = cols
    round 요청
    round 확인
  $처리 = cols
    round 배정
    round 작업
    round 완료
```

그려진 모습:

![06. 표 안에 그림과 목록 넣기 2](images/06-table-rich-2.svg)
