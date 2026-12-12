/** 결과 창 메시지. 확장 쪽과 결과 창이 주고받는 것의 모양이다 (implementation-plan 2절). */
import type { Warning } from '@mdv/engine';
import type { BlockFigure } from './convert';

export type ToPanel =
  /** 이미 그린 그림을 보이고 PNG 로 바꾼다 (단독 파일 빌드) */
  | { type: 'show'; svg: string; width: number; height: number; warnings: Warning[] }
  /**
   * 문서의 블록 하나를 결과 창에서 실제 측정값으로 그린다 (블록 이미지 저장).
   * html: 호스트가 그린 문서. 전용 블록의 자리와 조각이 들어 있다. line: 대상 블록의 내용 첫 줄
   */
  | { type: 'capture'; html: string; line: number }
  /**
   * 문서 전체를 결과 창에서 그린 뒤, 전용 블록을 그림으로 바꾼 HTML 을 돌려준다 (문서 변환).
   * html: 호스트가 그린 문서
   */
  | { type: 'convert'; html: string }
  /**
   * 문서의 전용 블록마다 그림을 만들어 SVG 와 PNG 로 돌려준다 (GitHub용 변환).
   * html: 호스트가 그린 문서
   */
  | { type: 'figures'; html: string };

export type FromPanel =
  | { type: 'ready' }
  | { type: 'result'; svg: string; pngBase64: string; warnings: number }
  | { type: 'converted'; html: string; warnings: number }
  | { type: 'figures'; figures: (BlockFigure & { pngBase64?: string })[]; lines: string[] }
  | { type: 'error'; message: string };
