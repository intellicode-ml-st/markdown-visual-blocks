# Markdown Visual Blocks

도식도, Markdown 문서 안에서 끝냅니다.

상자와 화살표, 화면 배치, 표까지 코드 몇 줄이면 됩니다. 쉽고 보다 직관적인 쓰기 방법을 통해 AI와 함께 씁니다.

## 첫 그림

### 결제 흐름

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {height: 64}
  circle #db DB
```

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {height: 64}
  circle #db DB
#web -> #api : 요청
#api -> #db : 기록
```

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {height: 64}
  rows
    circle #db DB
    box #mq 알림 큐 {border: dashed}
#web -> #api : 요청
#api -> #db : 기록
```

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {height: 64}
  rows
    circle #db DB
    box #mq 알림 큐 {border: dashed}
#web -> #api : 요청
#api -> #db : 기록
#api -> #mq : 알림
```

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {fill: lightblue, height: 64}
  rows
    circle #db DB
    box #mq 알림 큐 {border: dashed}
#web -> #api : 요청
#api -> #db : 기록
#api -> #mq : 알림
```

```mdv
title: 결제 흐름
ratio: 16:9
cols {gap: 36}
  round #web 웹 {height: 56}
  box #api 결제 API {fill: lightblue, height: 64}
  rows
    circle #db DB
    box #mq 알림 큐 {border: dashed}
  md @34% {padding: 6 14, fill: lightyellow}
    ### 정한 것
    - 결제는 **API 하나**로 받는다
    - 알림은 큐로 넘기고 바로 답한다
#web -> #api : 요청
#api -> #db : 기록
#api -> #mq : 알림
```

- 01-flow 2

### 도형과 색

```mdv
style done
style todo
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

```mdv
style done {fill: lightblue}
style todo
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

```mdv
style done {fill: lightblue}
style todo {fill: lightyellow}
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

```mdv
style done {fill: lightgreen}
style todo {fill: lightyellow}
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

```mdv
style done {fill: lightgreen}
style todo {fill: lightyellow, border: dashed}
cols
  round .done 설계
  round .done 구현
  round .todo 검증
  round .todo 배포
```

- 03-layout 3
- 05-table 2
- 06-table-rich 2 표 안에 그림 넣기
- 08-parts 1
- 10-summary 1

## 무엇을 그릴 수 있나

- **흐름** 9. 연결선
- **묶음** 4. 도형 (2)
- **화면 배치** 고정 화면: ratio
- **표** 표: table
- **되풀이** 블록 안에서 조각을 되풀이하기
- **Markdown 칸** 칸의 배경과 테두리

## 전과 후

칸을 합친 표도, 보이는 모양 그대로 씁니다.

## 원칙

- **코드 몇 줄이면 됩니다.** 들여쓰기로 칸을 나누고, 이름으로 도형을 잇습니다. 좌표와 크기는 도구가 정합니다.
- **모양은 한 번만 정합니다.** 색과 테두리는 스타일로, 자주 쓰는 배치는 양식으로 이름을 붙여 둡니다. 정의 한 곳을 고치면 그 이름을 쓴 그림이 모두 바뀝니다.
- **AI가 쓴 것도 바로 고칩니다.** 결과가 짧은 원문으로 남아, 읽고 고치기 쉽습니다.
- **어디서 열어도 같은 그림.** 문서가 정한 구조와 색 그대로 그립니다. 도구가 없으면 원문이 코드 블록으로 남습니다.

## 쓰는 곳

쓰던 편집기에서 그대로 씁니다. 설치 없이 이 페이지의 플레이그라운드에서도 써 볼 수 있습니다.

## 끝

시작해 보세요.
