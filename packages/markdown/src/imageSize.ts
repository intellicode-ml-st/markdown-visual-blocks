/**
 * 이미지 파일의 머리에서 크기와 종류를 읽는다. 단독 빌드가 이미지를 그림에 넣을 때 쓴다.
 * 화면도 호스트도 쓰지 않는다. 모르는 형식은 undefined 를 돌려준다.
 */
export interface ImageInfo {
  mime: string;
  width: number;
  height: number;
}

export function readImageInfo(bytes: Uint8Array): ImageInfo | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (from: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(from, Math.min(bytes.length, from + length)));

  // PNG: 서명 8바이트 뒤 IHDR 의 폭과 높이
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && ascii(12, 4) === 'IHDR') {
    return { mime: 'image/png', width: view.getUint32(16), height: view.getUint32(20) };
  }
  // GIF
  if (bytes.length >= 10 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) {
    return { mime: 'image/gif', width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  // JPEG: SOF 표식을 찾을 때까지 조각을 건너뛴다
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) return undefined;
      const marker = bytes[at + 1]!;
      const isFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        return { mime: 'image/jpeg', height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
      }
      at += 2 + view.getUint16(at + 2);
    }
    return undefined;
  }
  // SVG: width/height 또는 viewBox
  const head = new TextDecoder().decode(bytes.subarray(0, 2048));
  const tag = /<svg\b[^>]*>/i.exec(head)?.[0];
  if (tag) {
    const number = (name: string): number | undefined => {
      const value = new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`, 'i').exec(tag)?.[1];
      return value === undefined ? undefined : Number(value);
    };
    const box = /\sviewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/i.exec(tag);
    const width = number('width') ?? (box ? Number(box[1]) : undefined);
    const height = number('height') ?? (box ? Number(box[2]) : undefined);
    if (width && height) return { mime: 'image/svg+xml', width, height };
  }
  return undefined;
}
