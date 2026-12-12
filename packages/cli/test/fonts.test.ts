import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import {
  chooseFaces,
  collectionFaces,
  extractFace,
  fileReader,
  prepareFontFiles,
  type Face,
} from '../src/fonts';
import { pngFontOptions } from '../src/png';

/** name 표: 윈도 영어 갈래 이름(1) 하나 */
function nameTable(family: string): Buffer {
  const text = Buffer.from(family, 'utf16le').swap16();
  const head = Buffer.alloc(6 + 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(1, 2);
  head.writeUInt16BE(18, 4);
  [3, 1, 0x409, 1, text.length, 0].forEach((v, i) => head.writeUInt16BE(v, 6 + i * 2));
  return Buffer.concat([head, text]);
}

/** OS/2 표: 굵기와 기울임만 */
function os2Table(weight: number, italic: boolean): Buffer {
  const table = Buffer.alloc(78);
  table.writeUInt16BE(weight, 4);
  table.writeUInt16BE(italic ? 1 : 0, 62);
  return table;
}

/** 꼴 여럿을 담은 글꼴 모음(TTC). 꼴마다 name, OS/2, 그리고 표시용 표 하나(zzzz)를 둔다 */
function collection(faces: { family: string; weight: number; italic?: boolean }[]): Buffer {
  const parts: Buffer[] = [];
  const headerSize = 12 + faces.length * 4;
  const directorySize = 12 + 3 * 16;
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
      ['name', nameTable(face.family)],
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

const SAMPLE = [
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
      ['name', 1001],
      ['zzzz', 1002],
    ]);
    expect(tables[2]![2]).toBe('face-3-data');
    // 뗀 파일도 홀로 읽힌다
    expect(collectionFaces(readOf(alone))).toEqual([]);
  });

  it('갈래마다 보통(400)과 굵은(700)에 가장 가까운 바로 선 꼴만 고른다', () => {
    const faces = collectionFaces(readOf(collection(SAMPLE)));
    expect(chooseFaces(faces, ['sample sans']).map((f) => f.index)).toEqual([1, 3]);
    expect(chooseFaces(faces, ['Other']).map((f) => f.index)).toEqual([5]);
    expect(chooseFaces(faces, ['없는 글꼴'])).toEqual([]);
  });
});

describe('떼어 둔 글꼴 파일', () => {
  it('고른 꼴을 저장소에 쓰고, 다시 부르면 다시 쓰지 않는다', () => {
    const fonts = mkdtempSync(join(tmpdir(), 'mdv-fonts-src-'));
    const cache = mkdtempSync(join(tmpdir(), 'mdv-fonts-cache-'));
    writeFileSync(join(fonts, 'Sample.ttc'), collection(SAMPLE));
    writeFileSync(
      join(fonts, 'Broken.ttc'),
      Buffer.from('ttcf\u0000\u0001\u0000\u0000\u0000\u0000\u0000\u0009'),
    );
    const first = prepareFontFiles(['Sample Sans'], [fonts], cache);
    expect(first).toHaveLength(2);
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
    'macOS: 한글 글꼴을 떼어 두고, 떼어 둔 글꼴로 그린 그림은 시스템 글꼴로 그린 것과 같다',
    () => {
      const files = pngFontOptions().fontFiles;
      expect(files.some((f) => /AppleSDGothicNeo/.test(f))).toBe(true);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" font-family="'Apple SD Gothic Neo'" font-size="20"><rect width="300" height="80" fill="white"/><text x="10" y="30">한글 메뉴 Hello</text><text x="10" y="60" font-weight="bold">굵은 설명 World</text></svg>`;
      const system = new Resvg(svg, { font: { loadSystemFonts: true } }).render().pixels;
      const extracted = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: files } }).render()
        .pixels;
      expect(Buffer.compare(Buffer.from(system), Buffer.from(extracted))).toBe(0);
    },
    30000,
  );
});
