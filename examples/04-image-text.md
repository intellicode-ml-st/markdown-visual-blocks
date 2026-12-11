# 04. 그림과 설명 나란히

`image`로 그림을 놓고 옆에 설명을 적습니다. Markdown만으로는 그림 옆에 글을 놓을 수 없습니다.

## 그림 하나와 설명

```mdv
cols
  image ./assets/fig-a.png @40%
  md
    ### 실험 조건
    - 온도 **25도**
    - 반복 `3회`
    - 측정 간격 10분
```

그려진 모습:

![04. 그림과 설명 나란히 1](images/04-image-text-1.svg)

## 그림 여러 장

```mdv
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

그려진 모습:

![04. 그림과 설명 나란히 2](images/04-image-text-2.svg)
