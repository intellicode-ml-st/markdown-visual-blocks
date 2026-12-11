/**
 * 측정기 인터페이스. 엔진이 바깥에 요구하는 유일한 것이다 (ADR-003).
 */
export interface TextStyle {
  fontSize: number;
  bold: boolean;
}

export interface Measurer {
  /** 한 줄 글자열의 폭과 줄 높이. 줄바꿈은 엔진이 한다 */
  measureText(text: string, style: TextStyle): { width: number; lineHeight: number };
  /** 주어진 폭에서 빈자리 내용(Markdown 조각 또는 이미지)의 높이 */
  measureSlot(slotId: string, width: number): { height: number };
}
