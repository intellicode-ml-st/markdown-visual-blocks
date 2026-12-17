import { describe, expect, it } from 'vitest';
import { pickTag, remoteVersionTags } from './release-tag.mts';

const LS_REMOTE = [
  'aaa1\trefs/tags/0.1.0-rc.1',
  'ccc1\trefs/tags/0.1.0-rc.1^{}',
  'bbb2\trefs/tags/0.1.0-rc.2',
  'ddd3\trefs/tags/v1.0.0',
  'eee4\trefs/tags/release-notes',
].join('\n');

describe('원격의 판 번호 태그', () => {
  it('판 번호 꼴의 태그만, 주석 태그는 가리키는 커밋(^{} 줄)으로', () => {
    expect(remoteVersionTags(LS_REMOTE)).toEqual([
      { name: '0.1.0-rc.1', commit: 'ccc1' },
      { name: '0.1.0-rc.2', commit: 'bbb2' },
    ]);
  });
});

describe('빌드할 판 고르기', () => {
  const tags = remoteVersionTags(LS_REMOTE);
  /** origin/main 까지의 거리. main 에 없으면 null */
  const onMain = (distances: Record<string, number>) => (commit: string) => distances[commit] ?? null;

  it('주지 않으면 원격 태그 가운데 origin/main 에 가장 가까운 것 (로컬에만 있는 태그는 후보가 아니다)', () => {
    expect(pickTag(tags, undefined, onMain({ ccc1: 3, bbb2: 0 }))).toEqual({
      tag: '0.1.0-rc.2',
      commit: 'bbb2',
    });
    expect(pickTag(tags, undefined, onMain({ ccc1: 3 }))).toEqual({ tag: '0.1.0-rc.1', commit: 'ccc1' });
  });

  it('main 에 있는 원격 판 태그가 없으면 멈춘다', () => {
    expect(pickTag(tags, undefined, onMain({}))).toHaveProperty('error');
    expect(pickTag([], undefined, onMain({}))).toHaveProperty('error');
  });

  it('직접 준 이름도 원격의 판 번호 태그여야 한다 (로컬 태그, 브랜치, 커밋 이름은 멈춘다)', () => {
    const distances = onMain({ ccc1: 3, bbb2: 0 });
    expect(pickTag(tags, '0.1.0-rc.1', distances)).toEqual({ tag: '0.1.0-rc.1', commit: 'ccc1' });
    for (const wanted of ['9.9.9', 'origin/main', 'v1.0.0', 'ccc1'])
      expect(pickTag(tags, wanted, distances), wanted).toHaveProperty('error');
  });

  it('직접 준 원격 태그가 main 에 없으면 멈춘다', () => {
    expect(pickTag(tags, '0.1.0-rc.2', onMain({ ccc1: 3 }))).toHaveProperty('error');
  });
});
