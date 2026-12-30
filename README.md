# Markdown Visual Blocks

**Markdown 문서 안에서, 구조만 적어 도식과 화면 배치를 그립니다.**

> 개발 중인 판입니다. 문법과 동작이 바뀔 수 있습니다.

**[설치 없이 써 보기](https://claude.ai/artifact/UXTKAAMM1yqWySZTgpw66m)**: 소개, 문법 가이드, 사용 가이드, 플레이그라운드를 한 페이지에 모았습니다.

## 무엇을 제공하나

Markdown은 내용을 위에서 아래로 한 줄로만 늘어놓습니다. 개념을 그림으로 그리거나, 화면을 나눠 글과 표와 이미지를 나란히 놓으려면 HTML을 직접 쓰거나 다른 도구로 그림을 만들어 붙여야 합니다.

이 도구는 그 일을 **코드 블록 하나**로 하게 해 줍니다. 언어 이름이 `mdv`인 코드 블록에 구조를 적으면, 미리보기에서 그 자리에 그림이 그려집니다.

- **개념 도식**: 상자, 화살표, 표로 그리는 그림
- **영역 배치**: 화면을 행과 단으로 나누고, 칸마다 글·표·이미지를 넣기. 칸 안에는 보통의 Markdown을 그대로 적습니다
- **양식 재사용**: 배치를 한 번 정의해 두고 내용만 바꿔 여러 번 쓰기

좌표와 크기는 적지 않습니다. 배치는 도구가 합니다.

````markdown
```mdv
title: 한 문서 안에서
cols
  round #w 구조를 적는다
  round #p 미리보기에서 본다
  round #e 이미지로 내보낸다
#w -> #p
#p -> #e
```
````

![위 블록이 그려진 모습](examples/images/overview.svg)

연결 양쪽에는 `#이름`을 붙입니다. 양식의 값은 `$이름 = 지민`처럼 적고, 문장 안에서는 `text "안녕 $이름"`으로 씁니다. 연결선은 기본이 직선이고, 사이에 있는 도형을 피해 꺾이게 하려면 `#w -> #e {route: elbow}`처럼 적습니다. [문법 안내서](docs/guide/syntax.md)에서 표와 반복 예제도 볼 수 있습니다.

## 무엇이 좋아지나

### 칸을 합친 표

**전**: Markdown 표는 칸을 합치지 못합니다. HTML로 적어야 하고, 무엇을 그린 것인지 원문에서 읽히지 않습니다.

```html
<table>
  <tr><th rowspan="2">구분</th><th colspan="2">1분기</th><th colspan="2">2분기</th></tr>
  <tr><th>목표</th><th>실적</th><th>목표</th><th>실적</th></tr>
  <tr><th>매출</th><td>100</td><td>104</td><td>120</td><td style="background:#f4c7c3">97</td></tr>
  <tr><th>이익</th><td>20</td><td>23</td><td>25</td><td>26</td></tr>
</table>
```

**후**: 표를 보이는 모양대로 적습니다. `<`는 왼쪽 칸과, `^`는 위 칸과 합칩니다.

````markdown
```mdv
style warn {fill: lightred}
table {head: 2, side: 1, widths: 20% * * * *}
  | 구분 | 1분기 | <    | 2분기 | <        |
  | ^    | 목표  | 실적 | 목표  | 실적     |
  | 매출 | 100   | 104  | 120   | .warn 97 |
  | 이익 | 20    | 23   | 25    | 26       |
```
````

![위 블록이 그려진 모습](examples/images/compare.svg)

### 도식

| | 전 | 후 |
|---|---|---|
| 그리기 | 그림 도구에서 그리고, 이미지로 내보내고, 문서에 링크를 건다 | 문서 안에 몇 줄을 적는다 |
| 고치기 | 원본 파일을 찾아 다시 그리고 다시 내보낸다 | 그 줄을 고친다. 미리보기가 바로 바뀐다 |
| 변경 이력 | 이미지 파일이라 무엇이 바뀌었는지 보이지 않는다 | 글자라서 바뀐 줄이 그대로 보인다 |
| 원본 | 그림의 원본이 문서와 따로 돌아다닌다 | 문서가 곧 원본이다 |

### 그 밖에 기대할 수 있는 것

- **문서가 깨지지 않습니다.** 이 도구가 없는 곳(GitHub, 다른 편집기)에서는 블록이 평범한 코드 블록으로 보입니다. 잘못 적은 줄이 있으면 어느 줄이 왜 틀렸는지 알려 주고, 그리지 못할 때는 원문을 그대로 둡니다.
- **예전 표기를 새 표기로 바꿔 줍니다.** 예전 표기의 연결(`a -> b`)과 값(`이름: 값`)은 편집기에서 바로 고치고, 여러 문서는 `mdv fix`로 한꺼번에 고칩니다. 다른 잘못이 함께 있는 줄은 그대로 두고 알립니다.
- **어디서 열어도 같은 구조입니다.** 배치를 화면에 맡기지 않고 도구가 전부 계산합니다. 같은 문서는 다른 PC에서도 같은 구조로 그려집니다.
- **쓰던 미리보기를 그대로 씁니다.** 따로 만든 뷰어가 아니라 VS Code와 Obsidian의 기본 미리보기에 그립니다. 수식이나 다른 확장이 그리는 것과 함께 쓸 수 있습니다.
- **도구가 없는 사람에게도 보낼 수 있습니다.** 문서를 HTML로 바꾸거나 블록을 이미지(SVG, PNG)로 저장합니다.
- **테마를 따릅니다.** 색을 적지 않은 선과 글자는 밝은 테마와 어두운 테마에 맞춰 그려집니다.
- **AI 에이전트와 함께 쓸 수 있습니다.** `mdv guide`가 한 쪽 문법 안내를 출력하고, `mdv check`가 틀린 줄을 알려 줍니다.

## 지원 대상

| 대상 | 되는 것 | 조건 |
|---|---|---|
| VS Code | 기본 Markdown 미리보기에 그리기, 문법 자동 완성, 편집기의 오류 표시와 옛 표기 고치기, 블록을 이미지로 저장, 문서를 HTML이나 GitHub용 Markdown으로 변환, 단독 파일(`.mdv`)을 이미지로 빌드 | 1.90 이상 |
| Obsidian | 읽기 화면과 편집 화면에 그리기, 문법 자동 완성, 편집 중 오류 표시와 옛 표기 고치기, 블록을 이미지로 저장, 문서를 HTML이나 GitHub용 Markdown으로 변환 | 1.4.0 이상. 데스크톱에서 확인했습니다 |
| 명령줄 | 틀린 줄 검사, 옛 표기 고치기, 문서를 HTML이나 Markdown으로 변환, 블록을 SVG·PNG로 저장, 에이전트용 문법 안내 출력 | Node.js 22 이상 |
| 브라우저 | 설치 없이 적어 보는 플레이그라운드 | [가이드 페이지](https://claude.ai/artifact/UXTKAAMM1yqWySZTgpw66m)를 열면 됩니다 |

지원하지 않는 것도 적어 둡니다.

- VS Code의 Markdown Preview Enhanced처럼 **자체 미리보기를 가진 확장**에는 그려지지 않습니다. 기본 미리보기를 쓰거나, 변환본(HTML)을 만들어 봅니다.
- **GitHub 화면**에서는 그려지지 않습니다. 코드 블록으로 보입니다. 그림으로 보이게 하려면 문서를 GitHub용 Markdown으로 변환해 이미지와 함께 올리거나, 블록을 이미지로 저장해 넣습니다.
- 막대 차트 같은 **수치 그래프**는 그리지 않습니다.

## 설치

아직 마켓플레이스에 올리지 않았습니다. GitHub 릴리스에서 받거나, 저장소를 받아 직접 만듭니다.

### 릴리스에서 받기

[릴리스 목록](https://github.com/intellicode-ml-st/markdown-visual-blocks/releases)에서 판을 고릅니다. 판마다 파일 넷이 붙어 있습니다. 판 번호에 `0.1.0-rc.1`처럼 `-`가 붙은 것은 시험판입니다.

| 파일 | 쓰는 곳 |
|---|---|
| `mdv-<판>.vsix` | VS Code |
| `main.js`, `manifest.json` | Obsidian (BRAT가 받아 갑니다) |
| `markdown-visual-blocks-<판>.tgz` | 명령줄 |

#### VS Code

1. `mdv-<판>.vsix`를 받습니다.
2. 명령 팔레트(`Cmd+Shift+P` 또는 `Ctrl+Shift+P`)에서 **Extensions: Install from VSIX...**를 고르고 받은 파일을 고릅니다.
3. Markdown 문서를 열고 명령 팔레트에서 **Markdown: Open Preview to the Side**를 실행합니다.

새 판은 자동으로 받지 않습니다. 새 판의 파일을 같은 방법으로 설치하면 덮어씁니다.

#### Obsidian

시험판 설치를 돕는 커뮤니티 플러그인 **BRAT**로 설치합니다. 새 판이 나오면 BRAT가 받아 줍니다.

1. **설정 → 커뮤니티 플러그인 → 탐색**에서 **BRAT**를 찾아 설치하고 켭니다.
2. BRAT 설정에서 **Add beta plugin**을 누르고, 저장소 칸에 `intellicode-ml-st/markdown-visual-blocks`를 넣어 추가합니다.
3. **설정 → 커뮤니티 플러그인**에서 **MD Visual Block**을 켭니다.

BRAT는 시험판도 받습니다. 한 판에 머물고 싶으면 BRAT에서 판을 고정합니다.

#### 명령줄

**Node.js 22 이상**이 필요합니다. 받을 판의 주소로 설치합니다. PNG를 만드는 변환기도 함께 설치됩니다.

```sh
npm install -g https://github.com/intellicode-ml-st/markdown-visual-blocks/releases/download/<판>/markdown-visual-blocks-<판>.tgz
```

`<판>`이 `0.1.0`이면 주소는 `.../releases/download/0.1.0/markdown-visual-blocks-0.1.0.tgz`입니다.

꾸러미 이름은 `markdown-visual-blocks`이고, 설치하면 `mdv` 명령이 생깁니다. npm 공개 저장소의 `mdv` 꾸러미는 다른 프로젝트의 것이니 `npm install -g mdv`로 설치하지 않습니다.

새 판으로 올릴 때는 새 판의 주소로 같은 설치 명령을 다시 실행합니다. `npm update -g`로는 올라가지 않습니다. 이 꾸러미는 npm 공개 저장소에 올리지 않아서, `npm update -g`는 그 이름을 공개 저장소에서 찾다가 오류를 냅니다.

```sh
mdv check 문서.md              # 파일을 만들지 않고 틀린 줄만 알림
mdv fix 문서.md                # 옛 표기를 새 표기로 바꿔 씀 (--dry-run: 보이기만)
mdv guide                      # 에이전트에게 줄 한 쪽 문법 안내
mdv convert 문서.md            # 문서_converted.html
mdv convert 문서.md --md       # 문서_converted.md
mdv convert 문서.md --image    # 블록마다 SVG와 PNG
mdv convert 문서.md --md --image   # GitHub용: 변환본은 이미지 파일을 참조
mdv convert 그림.mdv --image   # 단독 파일 하나를 이미지로
```

### 직접 만들기

저장소를 받아 만듭니다. **Node.js 26**이 필요합니다.

- 만드는 데 쓰는 개발 도구(시험, 코드 점검, 의존 규칙 검사 등)가 모두 지원하는 가장 높은 안정판으로 통일했습니다.
- 다른 판에서는 `npm install`이 멈춥니다(`.npmrc`의 `engine-strict`).
- nvm 같은 판 관리 도구를 쓰면 저장소의 `.nvmrc`를 보고 26을 고릅니다(`nvm use`).

```sh
git clone https://github.com/intellicode-ml-st/markdown-visual-blocks.git
cd markdown-visual-blocks
npm install
npm run package
```

끝나면 `release/` 폴더에 릴리스와 같은 파일 넷이 만들어집니다. 설치는 위와 같고, 다음 둘만 다릅니다.

- **Obsidian**: BRAT 대신 보관소 폴더 안에 `.obsidian/plugins/mdv/` 폴더를 만들고 `main.js`와 `manifest.json`을 넣습니다. 그리고 **설정 → 커뮤니티 플러그인**에서 **MD Visual Block**을 켭니다. 목록에 없으면 Obsidian을 다시 띄웁니다.
- **명령줄**: `npm install -g ./release/markdown-visual-blocks-<판>.tgz`로 설치합니다. 설치하지 않고 `node packages/cli/dist/mdv.mjs convert 문서.md`처럼 바로 실행해도 됩니다.

## 삭제

삭제해도 문서는 그대로입니다. `mdv` 블록은 다시 평범한 코드 블록으로 보입니다.

- **VS Code**: 확장 보기(`Cmd+Shift+X` 또는 `Ctrl+Shift+X`)에서 **MD Visual Block**을 찾아 **제거**를 누릅니다.
- **Obsidian**: **설정 → 커뮤니티 플러그인**에서 **MD Visual Block**을 끄고, 보관소의 `.obsidian/plugins/mdv/` 폴더를 지웁니다. BRAT로 설치했다면 BRAT의 목록에서도 지웁니다.
- **명령줄**: `npm uninstall -g markdown-visual-blocks`로 지웁니다. 설치하지 않고 저장소에서 바로 실행했다면 받은 저장소 폴더를 지웁니다.

도구가 만든 파일은 함께 지워지지 않습니다. 필요 없으면 직접 지웁니다.

- 문서 옆의 변환본: `이름_converted.html`, `이름_converted.md`
- 저장한 이미지: `이름-mdv-N.svg`, `이름-mdv-N.png`, 단독 파일의 `이름.svg`, `이름.png`

VS Code와 Obsidian은 변환본이 있는 문서를 저장할 때 변환본을 다시 만듭니다. 변환본 파일을 지우면 그만둡니다.

## 더 읽을 것

- [사용 가이드](docs/guide/usage.md): 미리보기, 변환, 이미지 저장, 문제가 생겼을 때
- [문법 가이드](docs/guide/syntax.md): 한눈에 보기, 오브젝트 한 줄, 칸과 도형 크기, 속성 순서, 표와 양식
- [에이전트용 안내](docs/guide/agents.md): AI 에이전트에게 문서를 맡길 때 함께 줄 한 쪽 요약
- [예제](examples/README.md): 문서 11개. [주문 처리 예제](examples/11-authoring.md)에서 가이드, `repeat`, `@auto`를 함께 써 볼 수 있습니다.

## 라이선스

GNU 일반 공중 사용 허가서 3판만(GPL-3.0-only) 따릅니다. 이후 판은 적용되지 않습니다. 전문은 [LICENSE](LICENSE)에 있습니다.

Copyright (C) 2026 Intellicode Inc.

- 이 저장소의 릴리스에는 그 판의 소스 묶음(zip, tar.gz)이 함께 붙고, 릴리스 설명 첫 줄에 그 판의 소스 주소가 있습니다. 배포물에도 적혀 있습니다. Obsidian 플러그인과 명령줄 도구는 파일 첫 줄의 주석에, VS Code 확장과 명령줄 꾸러미는 `package.json`의 `repository`에 있습니다.
- 라이선스 사본은 VS Code 확장과 명령줄 꾸러미 안의 `LICENSE`, Obsidian 플러그인의 `main.js` 끝 주석에 들어 있습니다.
- 함께 묶어 배포하는 외부 코드(markdown-it 등)는 각자의 라이선스를 따릅니다. 그 라이선스 전문은 외부 코드를 묶은 결과물(명령줄 도구, Obsidian 플러그인, 플레이그라운드)의 끝에 주석으로 들어 있습니다.
