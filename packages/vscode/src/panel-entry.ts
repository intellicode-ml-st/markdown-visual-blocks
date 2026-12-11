/** 결과 창에 실리는 스크립트. */
import { startPanel } from '@mdv/web';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const api = acquireVsCodeApi();
startPanel(document, (message) => api.postMessage(message));
