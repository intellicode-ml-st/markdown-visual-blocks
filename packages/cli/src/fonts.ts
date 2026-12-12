/**
 * PNG 용 글꼴 준비. resvg-js 는 글자를 하나 그릴 때마다 그 글자의 글꼴 파일을 통째로 읽는다.
 * 그래서 그리는 시간이 "글자 수 × 글꼴 파일 크기" 를 따른다. macOS 의 한글 글꼴(Apple SD Gothic Neo)은
 * 굵기 18개를 담은 55MB 글꼴 모음(TTC)이라 글자 하나에 약 7ms 가 든다(한글 40줄에 3.7초).
 * 그래서 쓰는 글꼴의 보통 꼴과 굵은 꼴만 모음에서 떼어 임시 폴더에 두고 resvg 에 먼저 준다(한 굵기 약 3MB).
 * 같은 글꼴의 같은 꼴이라 그림은 바이트 단위로 같다. 어떤 실패든 빈 목록을 돌려준다(시스템 글꼴만으로 그림).
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/** 글꼴 모음 안의 꼴 하나 */
export interface Face {
  /** 모음 안의 번호 */
  index: number;
  /** 꼴의 표 목록이 시작하는 자리 */
  offset: number;
  family: string;
  weight: number;
  italic: boolean;
}

type Read = (position: number, length: number) => Buffer;

function reader(fd: number): Read {
  return (position, length) => {
    const buffer = Buffer.alloc(length);
    let done = 0;
    while (done < length) {
      const n = readSync(fd, buffer, done, length - done, position + done);
      if (n === 0) throw new Error('글꼴 파일이 중간에 끝남');
      done += n;
    }
    return buffer;
  };
}

interface Table {
  tag: string;
  checksum: number;
  offset: number;
  length: number;
}

function tablesAt(read: Read, offset: number): { header: Buffer; tables: Table[] } {
  const header = read(offset, 12);
  const count = header.readUInt16BE(4);
  const records = read(offset + 12, count * 16);
  const tables = Array.from({ length: count }, (_, i) => ({
    tag: records.toString('latin1', i * 16, i * 16 + 4),
    checksum: records.readUInt32BE(i * 16 + 4),
    offset: records.readUInt32BE(i * 16 + 8),
    length: records.readUInt32BE(i * 16 + 12),
  }));
  return { header, tables };
}

/** name 표에서 글꼴 이름. 큰 갈래 이름(16)이 있으면 그것, 없으면 갈래 이름(1). 윈도 영어 이름을 먼저 본다 */
function familyName(read: Read, table: Table): string {
  const data = read(table.offset, table.length);
  const count = data.readUInt16BE(2);
  const strings = data.readUInt16BE(4);
  const names = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    const [platform, encoding, language, id, length, offset] = [0, 2, 4, 6, 8, 10].map((k) =>
      data.readUInt16BE(at + k),
    ) as [number, number, number, number, number, number];
    if (id !== 1 && id !== 16) continue;
    const bytes = data.subarray(strings + offset, strings + offset + length);
    if (platform === 3 && (encoding === 1 || encoding === 10) && language === 0x409)
      names.set(`w${id}`, bytes.swap16().toString('utf16le'));
    else if (platform === 1 && encoding === 0 && language === 0)
      names.set(`m${id}`, bytes.toString('latin1'));
  }
  return names.get('w16') ?? names.get('w1') ?? names.get('m16') ?? names.get('m1') ?? '';
}

/** 글꼴 모음(TTC)의 꼴 목록. 모음이 아니면 빈 목록 */
export function collectionFaces(read: Read): Face[] {
  const head = read(0, 12);
  if (head.toString('latin1', 0, 4) !== 'ttcf') return [];
  const count = head.readUInt32BE(8);
  const offsets = read(12, count * 4);
  return Array.from({ length: count }, (_, index) => {
    const offset = offsets.readUInt32BE(index * 4);
    const { tables } = tablesAt(read, offset);
    const name = tables.find((t) => t.tag === 'name');
    const os2 = tables.find((t) => t.tag === 'OS/2');
    const os2Data = os2 ? read(os2.offset, Math.min(os2.length, 64)) : undefined;
    return {
      index,
      offset,
      family: name ? familyName(read, name) : '',
      weight: os2Data ? os2Data.readUInt16BE(4) : 400,
      // fsSelection 의 0번 비트가 기울임
      italic: os2Data && os2Data.length >= 64 ? (os2Data.readUInt16BE(62) & 1) === 1 : false,
    };
  });
}

/** 모음 안의 꼴 하나를 홀로 선 글꼴 파일(sfnt)로 만든다. 표는 그대로 옮기고 자리만 새로 적는다 */
export function extractFace(read: Read, offset: number): Buffer {
  const { header, tables } = tablesAt(read, offset);
  const directory = 12 + tables.length * 16;
  const padded = (n: number): number => (n + 3) & ~3;
  let at = directory;
  const placed = tables.map((table) => {
    const place = at;
    at += padded(table.length);
    return place;
  });
  const out = Buffer.alloc(at);
  header.copy(out, 0);
  tables.forEach((table, i) => {
    const record = 12 + i * 16;
    out.write(table.tag, record, 'latin1');
    out.writeUInt32BE(table.checksum, record + 4);
    out.writeUInt32BE(placed[i]!, record + 8);
    out.writeUInt32BE(table.length, record + 12);
    read(table.offset, table.length).copy(out, placed[i]!);
  });
  return out;
}

/** 갈래마다 보통(400)과 굵은(700) 꼴에 가장 가까운 바로 선 꼴을 고른다 */
export function chooseFaces(faces: Face[], families: string[]): Face[] {
  const wanted = new Set(families.map((f) => f.toLowerCase()));
  const chosen = new Set<Face>();
  const byFamily = new Map<string, Face[]>();
  for (const face of faces) {
    const key = face.family.toLowerCase();
    if (face.italic || !wanted.has(key)) continue;
    byFamily.set(key, [...(byFamily.get(key) ?? []), face]);
  }
  for (const list of byFamily.values())
    for (const target of [400, 700])
      chosen.add(
        list.reduce((best, face) =>
          Math.abs(face.weight - target) < Math.abs(best.weight - target) ? face : best,
        ),
      );
  return faces.filter((face) => chosen.has(face));
}

/** 운영체제의 글꼴 폴더 */
export function fontDirs(): string[] {
  const home = homedir();
  if (process.platform === 'darwin')
    return [
      '/System/Library/Fonts',
      '/System/Library/Fonts/Supplemental',
      '/Library/Fonts',
      join(home, 'Library/Fonts'),
    ];
  if (process.platform === 'win32') {
    const windows = process.env.WINDIR ?? 'C:\\Windows';
    const local = process.env.LOCALAPPDATA;
    return [join(windows, 'Fonts'), ...(local ? [join(local, 'Microsoft', 'Windows', 'Fonts')] : [])];
  }
  return [
    '/usr/share/fonts',
    '/usr/local/share/fonts',
    join(home, '.local/share/fonts'),
    join(home, '.fonts'),
  ];
}

/** 폴더 아래의 글꼴 모음 파일(.ttc). 리눅스의 글꼴 폴더는 여러 겹이라 네 겹까지 내려간다 */
function collections(dir: string, depth = 0): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return depth < 4 ? collections(path, depth + 1) : [];
    return /\.ttc$/i.test(entry.name) ? [path] : [];
  });
}

export const FONT_CACHE_DIR = join(tmpdir(), 'mdv-fonts');

/**
 * 이름이 families 에 든 글꼴을 글꼴 모음에서 떼어 cacheDir 에 두고 그 경로들을 돌려준다.
 * 떼어 둔 파일은 원본 파일의 크기와 수정 시각으로 이름을 지어 다시 쓴다. 어떤 실패든 빈 목록이다
 */
export function prepareFontFiles(families: string[], dirs = fontDirs(), cacheDir = FONT_CACHE_DIR): string[] {
  const out: string[] = [];
  for (const file of dirs.flatMap((dir) => collections(dir))) {
    try {
      const stat = statSync(file);
      const fd = openSync(file, 'r');
      try {
        const read = reader(fd);
        for (const face of chooseFaces(collectionFaces(read), families)) {
          const name = `${basename(file).replace(/[^\w.-]/g, '_')}-${stat.size}-${Math.round(stat.mtimeMs)}-${face.index}.ttf`;
          const target = join(cacheDir, name);
          if (!existsSync(target)) {
            mkdirSync(cacheDir, { recursive: true });
            // 여러 명령이 함께 돌아도 반쯤 쓴 파일을 읽지 않게, 다른 이름으로 쓴 뒤 바꾼다
            const partial = `${target}.${process.pid}.part`;
            writeFileSync(partial, extractFace(read, face.offset));
            renameSync(partial, target);
          }
          out.push(target);
        }
      } finally {
        closeSync(fd);
      }
    } catch {
      // 이 파일은 건너뛴다. 시스템 글꼴로 그려진다
    }
  }
  return out;
}

/** 파일 하나를 읽는 Read. 검사에서 쓴다 */
export function fileReader(path: string): { read: Read; close: () => void } {
  const fd = openSync(path, 'r');
  return { read: reader(fd), close: () => closeSync(fd) };
}
