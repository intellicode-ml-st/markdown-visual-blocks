# 문서 설정과 스타일, /help

설정 블록. 그림이 없어 코드 블록 그대로 보인다. `hide: yes`를 적으면 보이지 않는다.

```mdv
config
font-size: 13
fill: lightyellow
style head {fill: navy}
style key
  fill: lightgray
```

설정의 기본 채움색을 따르는 블록.

```mdv
cols
  round #a 요청
  round #b 처리
  round #c 응답 {fill: white}
a -> b
b -> c
```

설정의 스타일을 쓰는 표. 이 블록에는 스타일 정의가 없다.

```mdv
fill: none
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

이미지가 든 블록. 커서를 이 블록에 두고 "MDV: 커서가 있는 블록을 이미지로 저장"을 실행한다.

```mdv
fill: none
cols
  image ./fig-a.png @40%
  md
    **그림 설명**
    이미지 파일에도 서식대로 들어간다.
```

안내.

```mdv
/help
```
