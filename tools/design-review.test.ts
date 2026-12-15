import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DOCS, checkDesignReview, reviewedMajor } from './design-review.mts';
import { projectVersion } from './release/versions.mts';

const REPO = fileURLToPath(new URL('..', import.meta.url));

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

/** 설계서 다섯 개를 같은 내용으로 쓴 임시 폴더 */
function designDocsText(text: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-design-')));
  dirs.push(dir);
  for (const file of DESIGN_DOCS) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

/** 설계서 다섯 개를 같은 표시 줄로 쓴 임시 폴더. mark 가 undefined 면 표시 줄 없이 쓴다 */
function designDocs(mark: string | undefined): string {
  return designDocsText(['# 제목', '', ...(mark === undefined ? [] : [mark, '']), '본문', ''].join('\n'));
}

const MARK_1 = '> 설계 검토: 판 1.x (2027-03-02)';

describe('설계 검토 관문: 판의 첫 자리를 올릴 때', () => {
  it('표시가 지난 첫 자리면 다섯 개 모두 멈출 이유가 된다', () => {
    const problems = checkDesignReview(designDocs('> 설계 검토: 판 0.x (2026-12-15)'), '0.9.0', '1.0.0');
    expect(problems).toHaveLength(5);
    for (const [i, file] of DESIGN_DOCS.entries()) {
      expect(problems[i]).toContain(file);
      expect(problems[i]).toContain('판 0.x');
    }
  });

  it('새 첫 자리의 예비판도 막는다', () => {
    expect(
      checkDesignReview(designDocs('> 설계 검토: 판 0.x (2026-12-15)'), '0.9.0', '1.0.0-rc.1'),
    ).toHaveLength(5);
  });

  it('표시가 새 첫 자리와 같으면 통과한다', () => {
    expect(checkDesignReview(designDocs('> 설계 검토: 판 1.x (2027-03-02)'), '0.9.0', '1.0.0')).toEqual([]);
  });

  it.each([
    ['표시 줄이 없음', undefined],
    ['첫 자리 뒤가 x 가 아님', '> 설계 검토: 판 1.0 (2027-03-02)'],
    ['날짜가 없음', '> 설계 검토: 판 1.x'],
  ])('%s: 표시가 없는 것으로 보고 기대하는 꼴을 알려 준다', (_, mark) => {
    const problems = checkDesignReview(designDocs(mark), '0.9.0', '1.0.0');
    expect(problems).toHaveLength(5);
    expect(problems[0]).toContain('설계 검토 표시가 없다');
    expect(problems[0]).toContain('> 설계 검토: 판 <첫 자리>.x (YYYY-MM-DD)');
  });

  it.each([
    ['본문의 코드 블록에 예시 줄만 있음', ['# 제목', '', '본문', '', '```', MARK_1, '```', '']],
    ['표시가 제목 바로 아래가 아님', ['# 제목', '', '> 입력: x', '', MARK_1, '']],
    ['제목이 없음', [MARK_1, '', '본문', '']],
  ])('%s: 제목 바로 아래 줄이 아니면 표시로 보지 않는다', (_, lines) => {
    const problems = checkDesignReview(designDocsText(lines.join('\n')), '0.9.0', '1.0.0');
    expect(problems).toHaveLength(5);
    expect(problems[0]).toContain('설계 검토 표시가 없다');
  });

  it.each([
    ['줄 끝 공백', ['# 제목', '', `${MARK_1} `, '', '본문', ''].join('\n')],
    ['CRLF 줄끝', ['# 제목', '', MARK_1, '', '본문', ''].join('\r\n')],
  ])('%s: 눈에 보이지 않는 차이는 받아 준다', (_, text) => {
    expect(checkDesignReview(designDocsText(text), '0.9.0', '1.0.0')).toEqual([]);
  });

  it('설계서가 없으면 조용히 넘어가지 않는다', () => {
    const dir = designDocs('> 설계 검토: 판 1.x (2027-03-02)');
    rmSync(join(dir, 'docs/architecture.md'));
    expect(checkDesignReview(dir, '0.9.0', '1.0.0')).toEqual(['docs/architecture.md: 파일이 없다']);
  });
});

describe('설계 검토 관문: 첫 자리를 올리지 않을 때', () => {
  it.each([
    ['예비판에서 정식판으로', '1.0.0-rc.1', '1.0.0'],
    ['둘째 자리', '0.1.0', '0.2.0'],
    ['셋째 자리', '0.1.0', '0.1.1'],
  ])('%s: 표시를 보지 않는다 (설계서가 없어도 통과)', (_, current, next) => {
    const empty = realpathSync(mkdtempSync(join(tmpdir(), 'mdv-design-')));
    dirs.push(empty);
    expect(checkDesignReview(empty, current, next)).toEqual([]);
  });
});

describe('저장소의 설계서', () => {
  it('다섯 개 모두 표시가 있고, 표시의 첫 자리는 지금 판의 첫 자리 이상이다', () => {
    const major = Number(projectVersion(REPO).split('.')[0]);
    for (const file of DESIGN_DOCS) {
      const reviewed = reviewedMajor(readFileSync(join(REPO, file), 'utf8'));
      expect(reviewed, file).toBeTypeOf('number');
      expect(reviewed!, file).toBeGreaterThanOrEqual(major);
    }
  });

  it('다섯 개 모두 main 공개에서 빠진다 (dev-only.json)', () => {
    const { paths } = JSON.parse(readFileSync(join(REPO, 'dev-only.json'), 'utf8')) as { paths: string[] };
    for (const file of DESIGN_DOCS) expect(paths, file).toContain(file);
  });
});
