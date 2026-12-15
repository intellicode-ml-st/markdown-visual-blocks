import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 워크플로는 실제로 돌려 봐야 확인된다(check 는 PR 에서, release 는 예비판 태그에서).
// 이 시험은 고쳐도 눈에 잘 띄지 않는 안전 장치가 빠지지 않게 글로 고정한다.
const read = (name: string) => readFileSync(`.github/workflows/${name}`, 'utf8');
const check = read('check.yml');
const release = read('release.yml');

describe.each([
  ['check.yml', check],
  ['release.yml', release],
])('%s', (_, text) => {
  it('외부 액션은 GitHub 의 actions/ 것만 쓰고 커밋 해시로 고정한다', () => {
    const uses = [...text.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) expect(action).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40}$/);
  });

  it('비밀값은 Actions 가 주는 토큰만 쓴다', () => {
    const secrets = [...text.matchAll(/secrets\.(\w+)/g)].map((match) => match[1]);
    expect(secrets.filter((name) => name !== 'GITHUB_TOKEN')).toEqual([]);
  });

  it('기본 권한은 읽기만이다', () => expect(text).toMatch(/^permissions:\n {2}contents: read$/m));

  it('받은 저장소에 쓰기 자격을 남기지 않는다', () => {
    const checkouts = text.match(/uses: actions\/checkout@/g) ?? [];
    const persisted = text.match(/persist-credentials: false/g) ?? [];
    expect(persisted.length).toBe(checkouts.length);
  });
});

describe('check.yml', () => {
  it('dev 로 가는 PR 과 dev 로의 push 에서 돈다', () => {
    expect(check).toMatch(/pull_request:\n {4}branches: \[dev\]/);
    expect(check).toMatch(/push:\n {4}branches: \[dev\]/);
  });

  it('검사에 더해 릴리스와 같은 포장과 배포물 확인을 미리 돌린다', () => {
    for (const step of ['npm ci', 'npm run check', 'npm run package', 'node tools/release/verify.mjs']) {
      expect(check).toContain(step);
    }
  });
});

describe('release.yml', () => {
  it('판 번호 꼴의 태그 push 에서만 돈다', () => {
    expect(release).toMatch(/on:\n {2}push:\n {4}tags: \['\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+\*'\]\n/);
    expect(release).not.toMatch(/pull_request|workflow_dispatch|branches:/);
  });

  it('빌드 전에 태그 커밋이 main 에 있는지, 같은 릴리스가 없는지 본다', () => {
    expect(release).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main');
    expect(release).toContain('gh release view "$GITHUB_REF_NAME"');
  });

  it('태그와 판이 같은지 확인하고 배포물을 확인한다', () =>
    expect(release).toContain('node tools/release/verify.mjs --tag "$GITHUB_REF_NAME"'));

  it('명령줄 꾸러미를 Node 22, 24, 26 에서 설치해 돌려 본다', () => {
    expect(release).toContain('node: [22, 24, 26]');
    expect(release).toContain('npm install -g ./release/markdown-visual-blocks-');
  });

  it('쓰기 권한은 릴리스를 만드는 작업 하나에만 준다', () =>
    expect(release.match(/contents: write/g)).toHaveLength(1));

  it('릴리스는 앞의 작업이 다 통과한 뒤 초안으로 만들고, 파일 넷을 확인한 뒤 공개한다', () => {
    expect(release).toMatch(/needs: \[build, cli\]/);
    const create = release.indexOf('gh release create');
    const count = release.indexOf("--jq '.assets | length'");
    const publish = release.indexOf('--draft=false');
    expect(release.slice(create)).toMatch(/^gh release create "\$TAG" --draft --verify-tag/);
    expect(create).toBeGreaterThan(0);
    expect(count).toBeGreaterThan(create);
    expect(publish).toBeGreaterThan(count);
  });

  it('릴리스를 만들기 직전에 태그가 빌드한 커밋을 가리키는지 다시 본다', () => {
    // 실행 중에 태그를 옮기면, 옛 커밋으로 만든 배포물이 새 커밋을 가리키는 릴리스에 붙는다
    const fetched = release.indexOf('git fetch --force --no-tags origin "refs/tags/$TAG:refs/tags/$TAG"');
    // 양쪽 다 커밋으로 풀어 비교한다. GITHUB_SHA 가 태그 객체여도 맞게 동작한다
    const same = release.indexOf(
      'test "$(git rev-parse "refs/tags/$TAG^{commit}")" = "$(git rev-parse "$GITHUB_SHA^{commit}")"',
    );
    expect(fetched).toBeGreaterThan(0);
    expect(same).toBeGreaterThan(fetched);
    expect(release.indexOf('gh release create')).toBeGreaterThan(same);
  });

  it('판에 - 가 있으면 예비판으로 표시한다', () => expect(release).toMatch(/\*-\*\) PRE=--prerelease/));

  it('릴리스 본문 첫 줄은 그 판의 소스 주소다', () =>
    expect(release).toContain('이 판의 소스: https://github.com/${{ github.repository }}/tree/$TAG'));
});
