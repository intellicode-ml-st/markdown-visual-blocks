# 03. 화면 나누기

`cols`는 옆으로, `rows`는 아래로 나눕니다. 칸 안에 `md`를 두면 그 아래에 보통의 Markdown을 적습니다.

## 두 단

```mdv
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

그려진 모습:

![03. 화면 나누기 1](images/03-layout-1.svg)

## 크기 정하기

`@30%`처럼 적으면 그 칸의 크기입니다. 적지 않은 칸들이 나머지를 똑같이 나눕니다.

```mdv
cols
  box 메뉴 @20% {fill: lightgray}
  rows
    box 머리말 {fill: lightblue}
    md {padding: 12, border: solid}
      본문 자리입니다.
      여기에는 **Markdown**을 그대로 씁니다.
```

그려진 모습:

![03. 화면 나누기 2](images/03-layout-2.svg)

## 칸에 배경 넣기

```mdv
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

그려진 모습:

![03. 화면 나누기 3](images/03-layout-3.svg)
