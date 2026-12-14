/**
 * PNG 용 글꼴 준비. resvg-js 는 글자를 하나 그릴 때마다 그 글자의 글꼴 파일을 통째로 읽는다.
 * 그래서 그리는 시간이 "글자 수 × 글꼴 파일 크기" 를 따른다. macOS 의 한글 글꼴(Apple SD Gothic Neo)은
 * 굵기 18개를 담은 55MB 글꼴 모음(TTC)이라 글자 하나에 약 7ms 가 든다(한글 40줄에 3.7초).
 * 그래서 쓰는 글꼴의 보통 꼴과 굵은 꼴만 모음에서 떼어 임시 폴더에 두고 resvg 에 먼저 준다(한 굵기 약 3MB).
 * 같은 글꼴의 같은 꼴이라, 그 글꼴로 그리는 글자는 바이트 단위로 같다. 다만 지정한 글꼴에 없어 대체 글꼴로 그리는
 * 글자(전각 Ａ 등)는 고르는 대체 글꼴이 달라질 수 있다. 어떤 실패든 빈 목록을 돌려준다(시스템 글꼴만으로 그림).
 */
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';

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
    // 두 기록이 같은 문자열 자리를 가리킬 수 있어 원본을 뒤집지 않고 복사본을 뒤집는다. 홀수 길이는 깨진 기록이다
    if (platform === 3 && (encoding === 1 || encoding === 10) && language === 0x409) {
      if (bytes.length % 2 === 0) names.set(`w${id}`, Buffer.from(bytes).swap16().toString('utf16le'));
    } else if (platform === 1 && encoding === 0 && language === 0)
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

/** 파일 전체 체크섬이 맞춰야 하는 값 (OpenType head 표) */
const CHECKSUM_MAGIC = 0xb1b0afba;

/**
 * 모음 안의 꼴 하나를 홀로 선 글꼴 파일(sfnt)로 만든다. 표는 그대로 옮기고 자리만 새로 적는다.
 * 표 자리가 바뀌면 파일 전체 체크섬도 바뀌므로 head 표의 checkSumAdjustment 를 다시 계산한다.
 * 표별 체크섬은 규격상 이 값을 0으로 두고 계산하므로 그대로 둔다
 */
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
  const head = tables.findIndex((table) => table.tag === 'head');
  if (head >= 0 && tables[head]!.length >= 12) {
    const adjustment = placed[head]! + 8;
    out.writeUInt32BE(0, adjustment);
    let sum = 0;
    for (let i = 0; i < out.length; i += 4) sum = (sum + out.readUInt32BE(i)) >>> 0;
    out.writeUInt32BE((CHECKSUM_MAGIC - sum) >>> 0, adjustment);
  }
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

/**
 * 떼어 둔 글꼴을 둘 폴더. 남이 파일을 심을 수 없게 사용자마다 따로 있는 곳을 쓴다.
 * macOS 와 Windows 의 임시 폴더는 사용자마다 따로 있다. 리눅스의 임시 폴더(/tmp)는 모든 계정이 함께 쓰므로
 * 사용자 캐시 폴더($XDG_CACHE_HOME, 없으면 ~/.cache)를 쓴다. XDG 규칙대로 절대 경로가 아닌 값은 무시한다
 */
export function fontCacheDir(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
  temp = tmpdir(),
): string {
  if (platform === 'darwin' || platform === 'win32') return join(temp, 'mdv-fonts');
  const xdg = env.XDG_CACHE_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, '.cache'), 'mdv-fonts');
}

/** 떼어 둔 파일의 형식. 파일 내용을 바꾸면 올려서 옛 파일을 다시 쓰지 않게 한다 (2: 전체 체크섬을 맞춤) */
const CACHE_FORMAT = 2;

/** 현재 사용자의 것인가. 사용자 번호가 없는 운영체제(Windows)에서는 보지 않는다 */
const ownedByMe = (stat: Stats): boolean => !process.getuid || stat.uid === process.getuid();

/**
 * 저장소 폴더를 만들고, 심볼릭 링크가 아닌 내 폴더이며 남이 쓸 수 없는지 확인한다. 아니면 예외를 던진다.
 * 이미 있던 폴더의 권한은 바꾸지 않는다 (남이 만든 폴더라면 바꿀 수도 없다)
 */
function privateDir(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || !ownedByMe(stat)) throw new Error(`글꼴 저장소를 쓸 수 없음: ${dir}`);
  if (process.platform !== 'win32' && (stat.mode & 0o022) !== 0)
    throw new Error(`글꼴 저장소에 남이 쓸 수 있음: ${dir}`);
}

/**
 * 떼어 둔 파일의 이름: <원본>.ttc-<크기>-<수정 시각>-<꼴 번호>[.v<형식 번호>].ttf. 번호가 없으면 첫 형식(1).
 * 원본은 언제나 .ttc 파일이라(대소문자 무관) 그 확장자까지 맞춰, 날짜를 붙인 사용자 글꼴 등을 지우지 않는다
 */
const CACHE_NAME = /^[\w.-]+\.ttc-\d+-\d+-\d+(?:\.v(\d+))?\.ttf$/i;

/**
 * 지금보다 옛 형식으로 떼어 둔 내 파일을 지운다. 이 이름 형식이 아닌 파일(사용자가 둔 글꼴 등)과
 * 더 새 형식의 파일(새 판의 CLI 가 함께 깔린 경우)은 두고, 지우지 못한 것도 그대로 둔다
 */
function removeOldFormats(dir: string): void {
  for (const name of readdirSync(dir)) {
    const match = CACHE_NAME.exec(name);
    if (!match || Number(match[1] ?? 1) >= CACHE_FORMAT) continue;
    const path = join(dir, name);
    try {
      const stat = lstatSync(path);
      if (stat.isFile() && ownedByMe(stat)) unlinkSync(path);
    } catch {
      // 다른 명령이 먼저 지웠을 수 있다
    }
  }
}

/** 떼어 둔 파일이 이미 있는가. 내 일반 파일만 인정한다(링크나 남의 파일은 쓰지도 덮지도 않는다) */
function cached(path: string): 'yes' | 'no' | 'unusable' {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return 'no';
  }
  return stat.isFile() && ownedByMe(stat) ? 'yes' : 'unusable';
}

/**
 * 이름이 families 에 든 글꼴을 글꼴 모음에서 떼어 cacheDir 에 두고 그 경로들을 돌려준다.
 * 떼어 둔 파일은 원본 파일의 크기와 수정 시각으로 이름을 지어 다시 쓴다. 어떤 실패든 빈 목록이다
 */
export function prepareFontFiles(families: string[], dirs = fontDirs(), cacheDir = fontCacheDir()): string[] {
  const out: string[] = [];
  let ready = false;
  for (const file of dirs.flatMap((dir) => collections(dir))) {
    try {
      const stat = statSync(file);
      const fd = openSync(file, 'r');
      try {
        const read = reader(fd);
        for (const face of chooseFaces(collectionFaces(read), families)) {
          if (!ready) {
            privateDir(cacheDir);
            ready = true;
            removeOldFormats(cacheDir);
          }
          const name = `${basename(file).replace(/[^\w.-]/g, '_')}-${stat.size}-${Math.round(stat.mtimeMs)}-${face.index}.v${CACHE_FORMAT}.ttf`;
          const target = join(cacheDir, name);
          const state = cached(target);
          if (state === 'unusable') continue;
          if (state === 'no') {
            // 여러 명령이 함께 돌아도 반쯤 쓴 파일을 읽지 않게, 다른 이름으로 쓴 뒤 바꾼다.
            // 임시 이름은 미리 알 수 없게 하고, 이미 있으면 따라가지 않고 실패한다(wx)
            const partial = `${target}.${process.pid}-${randomBytes(6).toString('hex')}.part`;
            try {
              writeFileSync(partial, extractFace(read, face.offset), { flag: 'wx', mode: 0o600 });
              renameSync(partial, target);
            } catch (error) {
              try {
                unlinkSync(partial);
              } catch {
                // 만들지 못했으면 지울 것도 없다
              }
              throw error;
            }
          }
          out.push(target);
        }
      } finally {
        closeSync(fd);
      }
    } catch {
      // 이 파일은 건너뛴다. 시스템 글꼴로 그려진다. 저장소를 쓸 수 없으면 모든 파일이 여기로 온다
    }
  }
  return out;
}

/** 파일 하나를 읽는 Read. 검사에서 쓴다 */
export function fileReader(path: string): { read: Read; close: () => void } {
  const fd = openSync(path, 'r');
  return { read: reader(fd), close: () => closeSync(fd) };
}
