/** 명령을 실제 인자로 돌려 저장된 파일을 본다. 시간이 걸리는 PNG 만 만들지 않은 것으로 흉내 낸다 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/png', () => ({ toPng: () => Promise.resolve({ missing: true, reason: 'PNG 없음' }) }));

const F = '```';
const argv = process.argv;
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'mdv-cli-'));
  vi.resetModules();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  process.argv = argv;
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

it.each([
  ['--md --image', ['--md', '--image']],
  ['--image', ['--image']],
])('%s: 문서 이름이 NFD 여도 이미지 파일의 이름은 NFC 이고 링크와 같다 (#65)', async (_, flags) => {
  const file = join(folder, `${'풀린이름'.normalize('NFD')}.md`);
  writeFileSync(file, `${F}mdv\nbox 가\n${F}\n`);
  process.argv = ['node', 'mdv', 'convert', file, ...flags];
  await import('../src/main');

  expect(readdirSync(folder).filter((name) => name.includes('-mdv-'))).toEqual(['풀린이름-mdv-1.svg']);
  if (!flags.includes('--md')) return;
  const converted = readFileSync(file.replace(/\.md$/, '_converted.md'), 'utf8');
  expect(converted).toContain(`![그림 1](${encodeURIComponent('풀린이름-mdv-1.svg')})`);
});
