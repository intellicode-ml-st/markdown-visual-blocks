# 10. 한 장 요약

앞의 것들을 한 블록에 모았습니다. 도식, 글, 표가 한 화면에 들어갑니다. `ratio: 16:9`로 화면의 비율을 고정했습니다.

```mdv
title: 주문 서비스 한 장 요약
ratio: 16:9
style head {fill: navy}
style key {fill: lightgray}
style ok {fill: lightgreen}
style bad {fill: lightred}
rows {gap: 14}
  cols @60%
    group 구조 @60%
      cols {gap: 44}
        rows
          round #web 웹
          round #app 앱
        box #api 주문 API {fill: lightblue, width: 110, height: 64}
        rows
          circle #db DB
          box #mq 메시지 큐 {border: dashed}
    md {padding: 6 14, fill: lightyellow}
      ### 핵심 결정
      - 주문은 **API 하나**로만 받는다
      - 알림은 큐로 넘기고 `0.5초` 안에 응답한다
      - 읽기는 캐시, 쓰기는 DB
  rows {border: solid, divider: solid, gap: 0}
    cols {each: head}
      text 항목 @24%
      text 목표
      text 현재
      text 상태 @16%
    cols
      text .key 응답 시간 @24%
      text 0.5초 이내
      text 0.42초
      text .ok 달성 @16%
    cols
      text .key 가용성 @24%
      text 99.9%
      text 99.7%
      text .bad 미달 @16%
    cols
      text .key 배포 주기 @24%
      text 주 1회
      text 주 2회
      text .ok 달성 @16%
#web -> #api
#app -> #api
#api -> #db : 저장
#api -> #mq : 알림
```

그려진 모습:

![10. 한 장 요약 1](images/10-summary-1.svg)
