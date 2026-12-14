import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  chooseFaces,
  collectionFaces,
  extractFace,
  fileReader,
  fontCacheDir,
  prepareFontFiles,
  type Face,
} from '../src/fonts';
import { pngFontOptions } from '../src/png';

/** 시험이 만든 임시 폴더. 시험마다 지운다 */
const made: string[] = [];
const tempDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * name 표: 윈도 영어 이름 기록들. 기본은 갈래 이름(1) 하나.
 * - shared: 큰 갈래 이름(16)도 같은 문자열 자리를 가리킨다
 * - odd: 앞에 길이가 홀수인 깨진 큰 갈래 이름(16)을 둔다
 */
function nameTable(family: string, kind: 'plain' | 'shared' | 'odd' = 'plain'): Buffer {
  const text = Buffer.from(family, 'utf16le').swap16();
  const records: [id: number, length: number][] =
    kind === 'shared'
      ? [
          [1, text.length],
          [16, text.length],
        ]
      : kind === 'odd'
        ? [
            [16, text.length - 1],
            [1, text.length],
          ]
        : [[1, text.length]];
  const head = Buffer.alloc(6 + records.length * 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(records.length, 2);
  head.writeUInt16BE(head.length, 4);
  records.forEach(([id, length], r) =>
    [3, 1, 0x409, id, length, 0].forEach((v, i) => head.writeUInt16BE(v, 6 + r * 12 + i * 2)),
  );
  return Buffer.concat([head, text]);
}

/** head 표: 54바이트. 8번 자리가 전체 체크섬 조정값(checkSumAdjustment) */
function headTable(): Buffer {
  const table = Buffer.alloc(54);
  table.writeUInt32BE(0x00010000, 0);
  table.writeUInt32BE(0x12345678, 8);
  table.writeUInt32BE(0x5f0f3cf5, 12);
  return table;
}

/** OS/2 표: 굵기와 기울임만 */
function os2Table(weight: number, italic: boolean): Buffer {
  const table = Buffer.alloc(78);
  table.writeUInt16BE(weight, 4);
  table.writeUInt16BE(italic ? 1 : 0, 62);
  return table;
}

interface SampleFace {
  family: string;
  weight: number;
  italic?: boolean;
  name?: Buffer;
}

/** 꼴 여럿을 담은 글꼴 모음(TTC). 꼴마다 OS/2, head, name, 그리고 표시용 표 하나(zzzz)를 둔다 */
function collection(faces: SampleFace[]): Buffer {
  const parts: Buffer[] = [];
  const headerSize = 12 + faces.length * 4;
  const directorySize = 12 + 4 * 16;
  let at = headerSize + faces.length * directorySize;
  const header = Buffer.alloc(headerSize);
  header.write('ttcf', 0, 'latin1');
  header.writeUInt32BE(0x00010000, 4);
  header.writeUInt32BE(faces.length, 8);
  const directories: Buffer[] = [];
  faces.forEach((face, i) => {
    header.writeUInt32BE(headerSize + i * directorySize, 12 + i * 4);
    const tables: [string, Buffer][] = [
      ['OS/2', os2Table(face.weight, face.italic ?? false)],
      ['head', headTable()],
      ['name', face.name ?? nameTable(face.family)],
      ['zzzz', Buffer.from(`face-${i}-data`)],
    ];
    const directory = Buffer.alloc(directorySize);
    directory.writeUInt32BE(0x00010000, 0);
    directory.writeUInt16BE(tables.length, 4);
    tables.forEach(([tag, data], k) => {
      const record = 12 + k * 16;
      directory.write(tag, record, 'latin1');
      directory.writeUInt32BE(1000 + k, record + 4);
      directory.writeUInt32BE(at, record + 8);
      directory.writeUInt32BE(data.length, record + 12);
      const padded = Buffer.alloc((data.length + 3) & ~3);
      data.copy(padded);
      parts.push(padded);
      at += padded.length;
    });
    directories.push(directory);
  });
  return Buffer.concat([header, ...directories, ...parts]);
}

const readOf =
  (buffer: Buffer) =>
  (position: number, length: number): Buffer =>
    Buffer.from(buffer.subarray(position, position + length));

const SAMPLE: SampleFace[] = [
  { family: 'Sample Sans', weight: 300 },
  { family: 'Sample Sans', weight: 400 },
  { family: 'Sample Sans', weight: 400, italic: true },
  { family: 'Sample Sans', weight: 700 },
  { family: '.Sample SansI', weight: 400 },
  { family: 'Other', weight: 400 },
];

describe('글꼴 모음 읽기', () => {
  it('꼴마다 이름, 굵기, 기울임을 읽는다', () => {
    const faces = collectionFaces(readOf(collection(SAMPLE)));
    expect(faces.map(({ family, weight, italic }) => ({ family, weight, italic }))).toEqual(
      SAMPLE.map((f) => ({ ...f, italic: f.italic ?? false })),
    );
  });

  it('두 이름 기록이 같은 문자열을 가리켜도, 길이가 홀수인 깨진 기록이 있어도 이름을 읽는다', () => {
    const faces = collectionFaces(
      readOf(
        collection([
          { family: 'Sample Sans', weight: 400, name: nameTable('Sample Sans', 'shared') },
          { family: 'Sample Sans', weight: 700, name: nameTable('Sample Sans', 'odd') },
        ]),
      ),
    );
    expect(faces.map((f) => f.family)).toEqual(['Sample Sans', 'Sample Sans']);
  });

  it('모음이 아닌 파일은 빈 목록이다', () => {
    const single = Buffer.alloc(64);
    single.writeUInt32BE(0x00010000, 0);
    expect(collectionFaces(readOf(single))).toEqual([]);
  });

  it('꼴 하나를 떼면 그 꼴의 표만 같은 내용으로 옮긴다', () => {
    const file = collection(SAMPLE);
    const [, , , bold] = collectionFaces(readOf(file)) as Face[];
    const alone = extractFace(readOf(file), bold!.offset);
    expect(alone.readUInt32BE(0)).toBe(0x00010000);
    const count = alone.readUInt16BE(4);
    const tables = Array.from({ length: count }, (_, i) => {
      const record = 12 + i * 16;
      const offset = alone.readUInt32BE(record + 8);
      expect(offset % 4).toBe(0);
      return [
        alone.toString('latin1', record, record + 4),
        alone.readUInt32BE(record + 4),
        alone.toString('latin1', offset, offset + alone.readUInt32BE(record + 12)),
      ];
    });
    expect(tables.map(([tag, checksum]) => [tag, checksum])).toEqual([
      ['OS/2', 1000],
      ['head', 1001],
      ['name', 1002],
      ['zzzz', 1003],
    ]);
    expect(tables[3]![2]).toBe('face-3-data');
    // 뗀 파일도 홀로 읽힌다
    expect(collectionFaces(readOf(alone))).toEqual([]);
  });

  it('뗀 파일의 전체 체크섬을 규격 값(0xB1B0AFBA)에 맞춘다', () => {
    const file = collection(SAMPLE);
    const [, bold] = collectionFaces(readOf(file)) as Face[];
    expect(fileChecksum(extractFace(readOf(file), bold!.offset))).toBe(0xb1b0afba);
  });

  it('갈래마다 보통(400)과 굵은(700)에 가장 가까운 바로 선 꼴만 고른다', () => {
    const faces = collectionFaces(readOf(collection(SAMPLE)));
    expect(chooseFaces(faces, ['sample sans']).map((f) => f.index)).toEqual([1, 3]);
    expect(chooseFaces(faces, ['Other']).map((f) => f.index)).toEqual([5]);
    expect(chooseFaces(faces, ['없는 글꼴'])).toEqual([]);
  });
});

/** 파일 전체를 4바이트 정수로 더한 값 */
function fileChecksum(data: Buffer): number {
  let sum = 0;
  for (let i = 0; i + 4 <= data.length; i += 4) sum = (sum + data.readUInt32BE(i)) >>> 0;
  return sum;
}

describe('떼어 둔 글꼴의 저장소', () => {
  it('macOS 와 Windows 는 사용자마다 따로 있는 임시 폴더, 리눅스는 사용자 캐시 폴더를 쓴다', () => {
    expect(fontCacheDir('darwin', {}, '/home/u', '/var/folders/x/T')).toBe(
      join('/var/folders/x/T', 'mdv-fonts'),
    );
    expect(fontCacheDir('win32', {}, 'C:/Users/u', 'C:/Users/u/AppData/Local/Temp')).toBe(
      join('C:/Users/u/AppData/Local/Temp', 'mdv-fonts'),
    );
    expect(fontCacheDir('linux', {}, '/home/u', '/tmp')).toBe(join('/home/u/.cache', 'mdv-fonts'));
    expect(fontCacheDir('linux', { XDG_CACHE_HOME: '/data/cache' }, '/home/u', '/tmp')).toBe(
      join('/data/cache', 'mdv-fonts'),
    );
    // XDG 규칙: 절대 경로가 아니면 무시한다
    expect(fontCacheDir('linux', { XDG_CACHE_HOME: 'cache' }, '/home/u', '/tmp')).toBe(
      join('/home/u/.cache', 'mdv-fonts'),
    );
  });

  it.runIf(process.platform !== 'win32')('남도 쓸 수 있는 저장소 폴더는 쓰지 않는다', () => {
    const fonts = tempDir('mdv-fonts-src-');
    const cache = tempDir('mdv-fonts-cache-');
    writeFileSync(join(fonts, 'Sample.ttc'), collection(SAMPLE));
    chmodSync(cache, 0o777);
    expect(prepareFontFiles(['Sample Sans'], [fonts], cache)).toEqual([]);
    expect(readdirSync(cache)).toEqual([]);
  });

  it.runIf(process.platform !== 'win32')(
    '떼어 둘 자리에 심볼릭 링크가 있으면 따라가지도 쓰지도 않는다',
    () => {
      const fonts = tempDir('mdv-fonts-src-');
      const cache = tempDir('mdv-fonts-cache-');
      const victim = join(tempDir('mdv-fonts-victim-'), 'victim.txt');
      writeFileSync(victim, 'keep');
      writeFileSync(join(fonts, 'Sample.ttc'), collection(SAMPLE));
      const names = prepareFontFiles(['Sample Sans'], [fonts], cache);
      expect(names).toHaveLength(2);
      for (const name of names) {
        unlinkSync(name);
        symlinkSync(victim, name);
      }
      expect(prepareFontFiles(['Sample Sans'], [fonts], cache)).toEqual([]);
      expect(readFileSync(victim, 'utf8')).toBe('keep');
    },
  );
});

describe('떼어 둔 글꼴 파일', () => {
  it('고른 꼴을 저장소에 쓰고, 다시 부르면 다시 쓰지 않는다', () => {
    const fonts = tempDir('mdv-fonts-src-');
    const cache = join(tempDir('mdv-fonts-cache-'), 'new');
    writeFileSync(join(fonts, 'Sample.ttc'), collection(SAMPLE));
    writeFileSync(
      join(fonts, 'Broken.ttc'),
      Buffer.from('ttcf\u0000\u0001\u0000\u0000\u0000\u0000\u0000\u0009'),
    );
    const first = prepareFontFiles(['Sample Sans'], [fonts], cache);
    expect(first).toHaveLength(2);
    // 예전 형식으로 떼어 둔 파일만 지운다. 이름 형식이 다른 파일(사용자가 둔 글꼴 등)과 더 새 형식은 남긴다
    const kept = [
      'note.txt',
      'CustomFont.ttf',
      'CustomFont-2026-12-14.ttf',
      'Noto-1-2-3.ttf',
      'Sample.ttc-1-2-0.v3.ttf',
    ];
    for (const name of ['Sample.ttc-1-2-0.ttf', 'Sample.TTC-1-2-0.v1.ttf', ...kept])
      writeFileSync(join(cache, name), 'x');
    expect(prepareFontFiles(['Sample Sans'], [fonts], cache)).toEqual(first);
    expect(readdirSync(cache).sort()).toEqual(
      [...first.map((f) => f.slice(cache.length + 1)), ...kept].sort(),
    );
    // 새로 만든 저장소는 나만 읽고 쓴다
    if (process.platform !== 'win32') expect(statSync(cache).mode & 0o777).toBe(0o700);
    expect(readdirSync(cache).filter((f) => f.endsWith('.part'))).toEqual([]);
    const written = first.map((f) => statSync(f).mtimeMs);
    expect(prepareFontFiles(['Sample Sans'], [fonts], cache)).toEqual(first);
    expect(first.map((f) => statSync(f).mtimeMs)).toEqual(written);
    const { read, close } = fileReader(first[1]!);
    try {
      expect(collectionFaces(read)).toEqual([]);
    } finally {
      close();
    }
  });

  it('글꼴 폴더가 없으면 빈 목록이다', () => {
    expect(prepareFontFiles(['Sample Sans'], [join(tmpdir(), 'mdv-없는-폴더')], tmpdir())).toEqual([]);
  });

  it.runIf(process.platform === 'darwin')(
    'macOS: 한글 글꼴을 떼어 두고, 떼어 둔 글꼴로 그린 글자는 시스템 글꼴로 그린 것과 같다',
    () => {
      const files = pngFontOptions().fontFiles;
      expect(files.some((f) => /AppleSDGothicNeo/.test(f))).toBe(true);
      for (const file of files) expect(fileChecksum(readFileSync(file))).toBe(0xb1b0afba);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" font-family="'Apple SD Gothic Neo'" font-size="20"><rect width="300" height="80" fill="white"/><text x="10" y="30">한글 메뉴 Hello</text><text x="10" y="60" font-weight="bold">굵은 설명 World</text></svg>`;
      const system = new Resvg(svg, { font: { loadSystemFonts: true } }).render().pixels;
      const extracted = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: files } }).render()
        .pixels;
      expect(Buffer.compare(Buffer.from(system), Buffer.from(extracted))).toBe(0);
    },
    30000,
  );
});
