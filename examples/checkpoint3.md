# 확인 지점 3: 화면 품질과 공존

전용 블록 밖의 수식 $E = mc^2$ 과 아래의 Mermaid 도식은 이 확장과 무관하게 그려져야 한다.

```mermaid
graph LR
  A[Mermaid] --> B[그대로]
```

## 1. 늦게 그려지는 내용

수식과 코드가 든 칸. 높이가 내용에 맞아야 한다.

```mdv
cols {divider: solid}
  md {padding: 4 12}
    **수식**

    $$\int_0^1 x^2\,dx = \frac{1}{3}$$
  md {padding: 4 12}
    **코드**

    ```js
    const a = 1;
    const b = 2;
    ```
```

## 2. 웹 주소의 이미지

```mdv
cols
  image https://www.gstatic.com/webp/gallery/1.jpg @40%
  md
    왼쪽은 웹 주소의 이미지다. 다 불러오면 높이가 맞춰진다.
```

## 3. 경고의 두 등급

그렸지만 알릴 것이 있는 경우.

```mdv
cols
  box #a 요청
  bx #b 처리
a -> b
```

그리지 못한 경우. 원문이 그대로 남는다.

```mdv
box
  """
  닫지 않은 글자
```

## 4. 숨긴 정의와 사용

이 문장과 다음 그림 사이에 정의 블록이 있지만 보이지 않는다.

```mdv
define 명함
hide: yes
cols
  circle $이름
  md $소개
```

```mdv
use 명함
이름: 김
소개: 정의 블록은 **숨겨져** 있다.
```

## 5. 고치지 않은 블록

```mdv
cols
  box #x 이 줄을 고친다
  box #y 그대로
x -> y
```

## 6. 칸 안의 Mermaid 도식

왼쪽 칸에 Mermaid 도식이, 오른쪽 칸에 설명이 놓여야 한다. 높이는 도식에 맞아야 한다.

```mdv
cols {divider: solid}
  md {padding: 4 12}
    ```mermaid
    graph TD
      A[요청] --> B{확인}
      B -->|예| C[처리]
      B -->|아니오| D[거절]
    ```
  md {padding: 4 12}
    **칸 안의 도식**

    - Mermaid가 그린다
    - 자리는 이 도구가 잡는다
```

## 7. 스타일

머리 줄과 첫 열의 모양을 한 번만 적은 표.

```mdv
style head {fill: navy}
style key {fill: lightgray}
rows {border: solid, divider: solid, gap: 0}
  cols {each: head}
    text 항목 @30%
    text 목표
    text 현재
  cols
    text .key 응답 시간 @30%
    text 0.5초 이내
    text 0.42초
```
