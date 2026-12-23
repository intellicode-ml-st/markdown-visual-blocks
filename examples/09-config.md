# 09. 문서 설정

문서의 모든 블록에 깔리는 기본값과 스타일을 한곳에 적습니다. 첫 줄이 `config`인 블록입니다.

## 설정 블록

설정 블록은 그림이 없어서 원문 그대로 보입니다. `hide: yes`를 적으면 자리를 감춥니다.

```mdv
config
fill: lightyellow
gap: 16
style key {fill: navy}
style note {fill: white, border: dashed}
```

## 설정을 따르는 블록

아래 두 블록은 색을 적지 않았지만 설정의 채움색을 씁니다. `.key`와 `.note`도 설정에서 옵니다.

```mdv
cols
  box 기본을 따름
  box .key 강조
  box .note 메모
```

그려진 모습:

![09. 문서 설정 1](images/09-config-1.svg)

```mdv
title: 다른 블록에서도 같은 모양
cols
  round #a 수집
  round #b .key 분석
  round #c 보고
#a -> #b
#b -> #c
```

그려진 모습:

![09. 문서 설정 2](images/09-config-2.svg)

## 블록에서 덮어쓰기

블록 맨 위에 적은 값이 설정을 이깁니다.

```mdv
fill: lightblue
gap: 40
cols
  box 이 블록만
  box 파란색
```

그려진 모습:

![09. 문서 설정 3](images/09-config-3.svg)
