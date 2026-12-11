# 02. 도형과 색

도형의 종류와 색, 테두리입니다. 같은 꾸밈을 여러 번 쓸 때는 `style`로 이름을 붙입니다.

## 도형의 종류

```mdv
cols
  box 사각형
  round 둥근 사각형
  circle 원
  diamond 마름모
  text 글자만
```

그려진 모습:

![02. 도형과 색 1](images/02-shapes-1.svg)

## 색과 테두리

```mdv
cols
  box 이름으로 {fill: lightblue}
  box 코드로 {fill: #fde8c8, stroke: #c0392b}
  box 점선 {border: dashed}
  box 어두운 색 {fill: navy}
  box 글자색 {color: red}
```

그려진 모습:

![02. 도형과 색 2](images/02-shapes-2.svg)

어두운 채움색 위의 글자는 저절로 밝아집니다.

## 스타일에 이름 붙이기

```mdv
style done {fill: lightgreen}
style todo {fill: lightyellow, border: dashed}
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

그려진 모습:

![02. 도형과 색 3](images/02-shapes-3.svg)
