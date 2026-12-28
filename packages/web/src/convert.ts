/**
 * 문서 변환: 호스트가 그린 문서(HTML)에서 전용 블록을 그림으로 바꾼다 (ADR-024).
 * 화면이 있는 곳이면 어디서나 같은 방식으로 돈다: VS Code 의 결과 창, 플레이그라운드, 다른 호스트의 어댑터.
 * 호스트를 모른다. 문서의 HTML 을 받아 HTML 을 돌려줄 뿐이다 (의존 규칙 2).
 */
import { formatWarning, type BlockResult } from '@mdv/engine';
import { composeSvg, FRAGMENT_CLASS, FRAGMENT_CSS } from './capture';
import { BLOCK_SELECTOR, mountAll, releaseRoot, resultOf, type MountOptions } from './mount';
import { svgToPngBase64 } from './png';

/** 파일에 넣지 못해 자리만 남긴 이미지. 어느 블록의 것인지 함께 적는다 */
export interface MissingImage {
  block: Element;
  line: string;
}

/** 늦게 읽히는 이미지가 자리를 다시 잡을 때까지 기다리는 시간 */
const SETTLE_MS = 400;

/**
 * 호스트가 그린 문서를 재는 자리에 놓고, 고정한 색으로 그린다.
 * whole: 문서 전체를 놓는다. 아니면 전용 블록만 놓는다.
 * 돌려준 work는 쓰고 나서 releaseRoot로 정리하고 지운다. 화면 실행부의 전체 설정은 바꾸지 않는다
 */
export async function stageDocument(
  doc: Document,
  html: string,
  whole: boolean,
): Promise<{ work: HTMLElement; missing: MissingImage[] }> {
  if (!doc.getElementById('mdv-fragment-css')) {
    const style = doc.createElement('style');
    style.id = 'mdv-fragment-css';
    style.textContent = FRAGMENT_CSS;
    doc.head.appendChild(style);
  }
  // 재는 자리. 보이지는 않지만 배치는 되어야 크기를 잴 수 있다
  const work = doc.createElement('div');
  work.style.cssText = 'position: absolute; left: -100000px; top: 0; width: 800px;';
  const rendered = new DOMParser().parseFromString(html, 'text/html');
  const parts = whole ? rendered.body.childNodes : rendered.querySelectorAll(BLOCK_SELECTOR);
  parts.forEach((part) => work.appendChild(doc.importNode(part, true)));
  doc.body.appendChild(work);
  try {
    // 블록 안에서, 파일에 넣을 수 없는 이미지(웹 주소, 읽지 못한 파일)는 자리만 남긴다
    const missing: MissingImage[] = [];
    work.querySelectorAll<HTMLImageElement>(`${BLOCK_SELECTOR} img`).forEach((img) => {
      if ((img.getAttribute('src') ?? '').startsWith('data:')) return;
      const name = img.dataset.src ?? img.getAttribute('src') ?? '';
      const holder = doc.createElement('div');
      holder.textContent = name;
      holder.style.cssText =
        'border: 1.5px dashed #999999; color: #666666; font-size: 12px; padding: 24px 8px; text-align: center;';
      const block = img.closest(BLOCK_SELECTOR)!;
      img.replaceWith(holder);
      missing.push({ block, line: `경고: 이미지를 파일에 포함하지 못함: "${name}". 자리만 표시함.` });
    });

    // 재는 자리만 한 문서로 보고, 이 범위에만 고정한 색을 쓴다.
    // 화면 실행부의 전체 설정은 건드리지 않는다. 기다리는 동안 미리보기가 다시 그려져도 제 색으로 그려진다
    const fixed: MountOptions = {
      colors: 'fixed',
      guides: false,
      prepareClone: (body) => body.classList.add(FRAGMENT_CLASS),
    };
    mountAll(doc, new Set(), work, fixed);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    // 기다린 뒤에는 전부 다시 잰다. 그 사이에 읽힌 이미지의 크기가 반영된다.
    // 화면이 보이지 않는 창에서는 다음 화면 갱신 때 하는 다시 배치가 돌지 않을 수 있어, 그것에 기대지 않는다
    mountAll(doc, new Set(work.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)), work, fixed);
    return { work, missing };
  } catch (error) {
    releaseRoot(work);
    work.remove();
    throw error;
  }
}

/** 변환이나 저장이 실패해도 임시 화면과 대기 중인 관찰을 함께 정리한다. */
export async function withStagedDocument<T>(
  doc: Document,
  html: string,
  whole: boolean,
  read: (work: HTMLElement, missing: MissingImage[]) => T,
): Promise<T> {
  const { work, missing } = await stageDocument(doc, html, whole);
  try {
    return read(work, missing);
  } finally {
    releaseRoot(work);
    work.remove();
  }
}

/**
 * 문서 전체에서 그려진 블록을 그림으로 바꾼 본문을 돌려준다.
 * 그리지 못한 블록은 원문 코드 블록으로 남고, 숨긴 블록은 빠진다
 */
export async function convertDocument(
  doc: Document,
  html: string,
): Promise<{ html: string; warnings: number }> {
  return withStagedDocument(doc, html, true, (work, missing) => {
    let warnings = missing.length;
    const reserved = new Set(
      [...work.querySelectorAll('[id]')].filter((e) => !e.closest(BLOCK_SELECTOR)).map((e) => e.id),
    );
    work.querySelectorAll<HTMLElement>(BLOCK_SELECTOR).forEach((wrapper) => {
      const result = resultOf(wrapper);
      if (!result) return;
      warnings += result.block.warnings.length;
      if (result.block.status === 'hidden') {
        wrapper.remove();
        return;
      }
      if (result.block.status !== 'drawn' || !result.block.svg) return;
      const figure = doc.createElement('div');
      figure.className = 'mdv-figure';
      const parsed = new DOMParser().parseFromString(
        composeSvg(result.block, result.slots, reserved),
        'image/svg+xml',
      );
      figure.appendChild(doc.importNode(parsed.documentElement, true));
      if (result.block.warnings.length > 0) {
        const list = doc.createElement('ul');
        for (const warning of result.block.warnings) {
          const item = doc.createElement('li');
          item.textContent = formatWarning(warning);
          list.appendChild(item);
        }
        figure.appendChild(list);
      }
      wrapper.replaceWith(figure);
    });
    return { html: work.innerHTML, warnings };
  });
}

/** 블록 하나의 그림. line 은 블록 내용의 첫 줄로, 원문의 블록과 짝을 짓는 데 쓴다 */
export interface BlockFigure {
  line: number;
  status: BlockResult['status'];
  /** 그려진 블록만 있다. 칸 안의 Markdown 이 서식대로 들어간, 파일로 저장할 그림이다 */
  svg?: string;
  width: number;
  height: number;
  /** 그 블록의 경고. 파일에 넣지 못한 이미지도 여기 든다 */
  warnings: string[];
}

/**
 * 문서의 전용 블록마다 그림을 만든다 (GitHub용 변환). 블록 이미지 저장과 같은 방식으로 실제 측정값으로 그린다.
 * 어느 블록을 무엇으로 바꿀지와 파일 이름은 부르는 쪽이 정한다.
 */
export async function captureDocument(doc: Document, html: string): Promise<BlockFigure[]> {
  return withStagedDocument(doc, html, false, (work, missing) => {
    const figures: BlockFigure[] = [];
    work.querySelectorAll<HTMLElement>(BLOCK_SELECTOR).forEach((wrapper) => {
      const result = resultOf(wrapper);
      if (!result) return;
      const { block, slots } = result;
      figures.push({
        line: Number(wrapper.dataset.mdvLine),
        status: block.status,
        ...(block.status === 'drawn' && block.svg ? { svg: composeSvg(block, slots) } : {}),
        width: block.width,
        height: block.height,
        warnings: [
          ...block.warnings.map(formatWarning),
          ...missing.filter((image) => image.block === wrapper).map((image) => image.line),
        ],
      });
    });
    return figures;
  });
}

/**
 * 그림마다 PNG 를 만든다. 한 블록의 PNG 가 실패해도 멈추지 않는다: 그 블록은 PNG 없이 두고 경고 줄을 더한다.
 * 변환은 끝까지 가고, 경고는 값으로 돌려준다 (ADR-012)
 */
export async function addPngs(
  figures: BlockFigure[],
): Promise<{ figures: (BlockFigure & { pngBase64?: string })[]; lines: string[] }> {
  const out: (BlockFigure & { pngBase64?: string })[] = [];
  const lines: string[] = [];
  for (const figure of figures) {
    if (!figure.svg) {
      out.push(figure);
      continue;
    }
    try {
      out.push({ ...figure, pngBase64: await svgToPngBase64(figure.svg, figure.width, figure.height) });
    } catch (error) {
      out.push(figure);
      const reason = error instanceof Error ? error.message : String(error);
      lines.push(`경고: 줄 ${figure.line}의 블록을 PNG로 만들지 못함. SVG만 저장함. ${reason}`);
    }
  }
  return { figures: out, lines };
}
