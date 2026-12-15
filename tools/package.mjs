/**
 * 배포물 네 파일을 release/ 에 만든다. 릴리스 워크플로가 이 폴더째 GitHub 릴리스에 붙인다.
 *
 *   mdv-<판>.vsix      VS Code 확장. 묶음 안에 LICENSE
 *   markdown-visual-blocks-<판>.tgz
 *                      명령줄 npm 꾸러미(명령 이름은 mdv). 묶음 안에 LICENSE, 설치하면 PNG 변환기도 함께 설치된다
 *   main.js            Obsidian 플러그인. 안에 머리 주석, GPL 전문, 외부 코드 고지
 *   manifest.json      Obsidian 플러그인 설명
 *
 * release/ 는 매번 비우고 다시 만든다. 예전 판의 파일이 남아 엉뚱한 파일이 릴리스에 붙지 않게 한다.
 * 실행: npm run package. 종료 코드: 0 성공, 1 어느 단계든 실패.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_PACKAGE, RELEASE_DIR, vsixFileName } from './release/artifacts.mts';
import { npmCommand, vsceCommand } from './release/commands.mts';
import { projectVersion } from './release/versions.mts';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, RELEASE_DIR);
const version = projectVersion(root);

/**
 * 명령을 돌리고, 실패하면 멈춘다. 묻는 창이 뜨면 기다리지 않고 실패하도록 표준 입력은 닫는다.
 * 명령은 commands.mts 가 만든 [node, [js 파일, ...]] 꼴이다(Windows 에서도 셸 없이 돈다).
 */
function run(label, [command, args], cwd = root) {
  const { status } = spawnSync(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
  if (status !== 0) {
    console.error(`실패: ${label}`);
    process.exit(1);
  }
}

run('npm run build', npmCommand(['run', 'build']));
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
// vsce 와 npm 은 묶음 폴더 맨 위의 LICENSE 만 넣는다. 원본은 저장소 맨 위 하나이고 복사본은 git 이 무시한다
for (const pkg of ['vscode', 'cli'])
  copyFileSync(join(root, 'LICENSE'), join(root, 'packages', pkg, 'LICENSE'));
run(
  'vsce package',
  vsceCommand(root, ['package', '--no-dependencies', '--out', join(out, vsixFileName(version))]),
  join(root, 'packages', 'vscode'),
);
run('npm pack', npmCommand(['pack', '--workspace', CLI_PACKAGE, '--pack-destination', out]));
for (const name of ['main.js', 'manifest.json']) {
  copyFileSync(join(root, 'packages', 'obsidian', 'dist', name), join(out, name));
}
console.log(`${RELEASE_DIR}/ 에 판 ${version} 의 배포물을 만들었다`);
