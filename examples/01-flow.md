# 01. 흐름도

상자를 나란히 놓고 화살표로 잇습니다. 이름(`#이름`)을 붙인 것끼리 `->`로 연결합니다.

## 가장 짧은 모양

```mdv
cols
  box #a 요청
  box #b 처리
  box #c 응답
#a -> #b
#b -> #c
```

그려진 모습:

![01. 흐름도 1](images/01-flow-1.svg)

## 묶음과 선의 글자

`group`으로 묶고, 화살표 뒤에 `: 글자`를 적으면 선에 글자가 붙습니다. 아래 마지막 줄을 `#order -> #db {stroke:red} : 저장 {color:navy}`로 바꾸면 선과 화살촉은 빨강, 글자는 남색이 됩니다.

```mdv
title: 주문 처리 흐름
cols
  round #user 사용자
  group #server 서버
    box #auth 인증
    box #order 주문 처리
  circle #db DB
#user -> #auth
#auth -> #order
#order -> #db : 저장
```

그려진 모습:

![01. 흐름도 2](images/01-flow-2.svg)

## 선의 종류

```mdv
cols {gap: 60}
  box #a 가
  box #b 나
  box #c 다
#a -- #b : 선
#b <-> #c : 양쪽
```

그려진 모습:

![01. 흐름도 3](images/01-flow-3.svg)

## 다른 상자를 피하는 선

선은 보통 직선이라 사이에 있는 상자를 지나갑니다. `{route: elbow}`를 적으면 꺾여서 피해 갑니다. 블록 맨 위에 `route: elbow`를 적으면 그 블록의 모든 선에 적용됩니다.

```mdv
cols {gap: 40}
  box #a 요청
  box #b 검사
  box #c 저장
#a -> #b
#b -> #c
#a -> #c {route: elbow} : 바로 저장
```

그려진 모습:

![01. 흐름도 4](images/01-flow-4.svg)
