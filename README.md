# Markdown Visual Blocks (mdv)

Markdown 문서의 코드 블록 안에 **구조만 적으면** 도식과 영역 배치가 그려지는 도구입니다. 좌표와 크기는 적지 않습니다. 배치는 도구가 합니다.

> 개발 중인 판입니다(0.0.1). 문법과 동작이 바뀔 수 있습니다.

## 이렇게 씁니다

문서에 언어 이름이 `mdv`인 코드 블록을 둡니다.

````markdown
```mdv
title: 한 문서 안에서
cols
  round #w 구조를 적는다
  round #p 미리보기에서 본다
  round #e 이미지로 내보낸다
w -> p
p -> e
```
````

미리보기에서는 그 자리에 그림이 그려집니다.

![위 블록이 그려진 모습](examples/overview.svg)

두 가지에 씁니다.

- **개념 도식**: 상자와 화살표
- **영역 배치**: 화면을 칸으로 나눠 글, 표, 이미지를 넣기. 칸 안에는 보통의 Markdown을 그대로 적습니다

도구가 없는 곳(GitHub, 다른 편집기)에서는 블록이 평범한 코드 블록으로 보입니다. 문서가 깨지지 않습니다.

## 쓸 수 있는 곳

| 곳 | 되는 것 |
|---|---|
| VS Code | 기본 Markdown 미리보기에 그리기, 편집기의 오류 표시, 블록을 이미지로 저장, 문서를 HTML로 변환, 단독 파일(`.mdv`) 빌드 |
| Obsidian | 읽기 화면과 편집 화면에 그리기, 문서를 HTML로 변환 |
| 명령줄 | 문서를 HTML이나 Markdown으로 변환, 블록을 SVG·PNG로 저장 |
| 브라우저 | 설치 없이 적어 보는 플레이그라운드 (`docs/guide/playground.html`) |

## 설치

아직 마켓플레이스에 올리지 않았습니다. 저장소를 받아 직접 만듭니다. Node.js가 필요합니다.

```sh
npm install
npm run package   # 전부 빌드하고 mdv.vsix 를 만든다
```

- **VS Code** (1.90 이상): 명령 팔레트의 **Extensions: Install from VSIX...**에서 `mdv.vsix`를 고릅니다. 그림은 기본 미리보기(**Markdown: Open Preview to the Side**)에서 보입니다.
- **Obsidian**: `packages/obsidian/dist`의 `main.js`와 `manifest.json`을 보관소의 `.obsidian/plugins/mdv/`에 넣고, 커뮤니티 플러그인에서 켭니다.
- **명령줄**: `packages/cli/dist/mdv.mjs`를 Node.js로 실행합니다.

```sh
node packages/cli/dist/mdv.mjs convert 문서.md              # 문서_converted.html
node packages/cli/dist/mdv.mjs convert 문서.md --md         # 문서_converted.md
node packages/cli/dist/mdv.mjs convert 문서.md --image      # 블록마다 SVG와 PNG
node packages/cli/dist/mdv.mjs convert 그림.mdv --image     # 단독 파일 하나를 이미지로
```

## 문서

- [사용 가이드](docs/guide/usage.md): 설치, 미리보기, 변환, 이미지 저장, 문제가 생겼을 때
- [문법 가이드](docs/guide/syntax.md): 종류, 속성, 표, 조각과 양식, 진단 번호
- [문법 명세](docs/syntax-spec.md): 문법의 규칙을 정한 문서
- [예제](examples): `showcase.md`, `table.md`, `reference.md` 등

## 저장소의 구성

| 폴더 | 내용 |
|---|---|
| `packages/engine` | 핵심 엔진. 글자를 받아 SVG를 낸다. 실행 시 의존성이 없고 상태를 갖지 않는다 |
| `packages/web` | 화면 공통부. 미리보기에 그리기, 문서 변환, 이미지 합성 |
| `packages/markdown` | 문서 공통부. Markdown 처리기에 끼어드는 지점, 블록 찾기, 진단 |
| `packages/vscode` | VS Code 확장 |
| `packages/obsidian` | Obsidian 플러그인 |
| `packages/cli` | 명령줄 도구 |
| `tools/guide` | 가이드와 플레이그라운드를 만드는 스크립트 |
| `docs` | 가이드, 문법 명세, 설계 문서 |

엔진은 바깥을 모릅니다. 호스트의 기능을 부르는 코드는 각 어댑터에만 있습니다. 이 규칙은 `npm run arch`가 검사합니다. 설계의 배경은 [architecture.md](docs/architecture.md)에 있습니다.

## 개발

```sh
npm run check     # 타입 검사, 린트, 테스트, 의존 규칙 검사
npm run build     # 확장, 플러그인, 명령줄 도구, 가이드를 빌드
npm run guide     # 가이드와 플레이그라운드만 다시 만든다
```

## 라이선스

아직 정하지 않았습니다. 정해지기 전까지 모든 권리는 저작권자에게 있습니다.
