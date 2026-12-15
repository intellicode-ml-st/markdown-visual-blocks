/** PNG 변환. 화면에서 SVG 를 PNG 로 바꾼다 (ADR-011). */
export function svgToPngBase64(svg: string, width: number, height: number, scale = 2): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('canvas 를 쓸 수 없다'));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try {
        const url = canvas.toDataURL('image/png');
        // 그릴 수 없는 캔버스(크기 한도를 넘거나 폭·높이가 0)는 예외 없이 "data:," 를 돌려준다. 실패로 본다
        const head = 'data:image/png;base64,';
        if (!url.startsWith(head) || url.length === head.length) {
          reject(new Error(`PNG 를 만들지 못했다 (캔버스 ${canvas.width}x${canvas.height})`));
          return;
        }
        resolve(url.slice(head.length));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    image.onerror = () => reject(new Error('SVG 를 이미지로 읽지 못했다'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
