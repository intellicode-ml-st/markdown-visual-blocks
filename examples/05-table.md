# 05. 표

`table` 아래에 한 줄에 한 행을 적습니다. Markdown 표로는 못 하는 칸 합치기와 칸의 색을 씁니다.

## 머리 행과 열의 폭

```mdv
table {head: 1, widths: 30% * *}
  | 항목      | 목표       | 현재   |
  | 응답 시간 | 0.5초 이내 | 0.42초 |
  | 오류율    | 0.1% 이하  | 0.08%  |
  | 가용성    | 99.9%      | 99.7%  |
```

그려진 모습:

![05. 표 1](images/05-table-1.svg)

## 칸 합치기와 칸의 색

`<`는 왼쪽 칸과, `^`는 위 칸과 합칩니다. 칸의 맨 앞에 `.스타일`을 적으면 그 칸에만 꾸밈이 걸립니다.

```mdv
style warn {fill: lightred}
style good {fill: lightgreen}
table {head: 2, side: 1, widths: 20% * * * *}
  | 구분 | 1분기 | <         | 2분기 | <        |
  | ^    | 목표  | 실적      | 목표  | 실적     |
  | 매출 | 100   | .good 104 | 120   | .warn 97 |
  | 이익 | 20    | .good 23  | 25    | .good 26 |
```

그려진 모습:

![05. 표 2](images/05-table-2.svg)

## 열마다 정렬

```mdv
table {head: 1, aligns: left center right, widths: 50% * *}
  | 품목       | 수량 | 금액    |
  | 서버 증설  | 2    | 480만원 |
  | 라이선스   | 10   | 120만원 |
  | 교육       | 1    | 60만원  |
```

그려진 모습:

![05. 표 3](images/05-table-3.svg)
