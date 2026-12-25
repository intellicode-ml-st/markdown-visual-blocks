/**
 * 명령과 파일 저장. 두 경우 모두 결과 창을 거쳐 SVG 와 PNG 를 쓴다 (ADR-011).
 * - 단독 파일 빌드: .mdv 파일 하나. 확장 쪽에서 추정 측정으로 그린다. 결과가 PC 와 무관하게 같다
 * - 블록 이미지 저장: Markdown 문서에서 커서가 있는 블록 하나. 결과 창에서 실제 측정값으로 그린다.
 *   문서의 정의, 사용, 설정이 적용되고 칸 안의 Markdown 이 서식대로 들어간다
 * 저장될 모습은 결과 창에 그대로 보인다 (R008).
 */
import * as vscode from 'vscode';
import {
  findSlots,
  formatWarning,
  render,
  type BlockResult,
  type ImageTable,
  type SourceBlock,
} from '@mdv/engine';
import {
  blockImageName,
  convertedPath,
  findBlocks,
  fromAttribute,
  imageNames,
  linkBlockImages,
  readImageInfo,
} from '@mdv/markdown';
import { convertedPage, createLatestRunner } from '@mdv/web';
import { openResultPanel } from './panel';

/** 문서에 적힌 이미지 경로의 파일을 읽는다. 찾지 못하면 예외가 난다 */
async function readImage(folder: vscode.Uri, source: string): Promise<Uint8Array> {
  let failure: unknown;
  for (const name of imageNames(source)) {
    try {
      return await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder, name));
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** 블록들이 쓰는 로컬 이미지를 읽어 그림에 넣을 자료로 만든다. 읽지 못한 것은 null 로 남긴다 */
async function loadImages(blocks: SourceBlock[], document: vscode.Uri): Promise<ImageTable> {
  const table: ImageTable = {};
  const folder = vscode.Uri.joinPath(document, '..');
  for (const slot of findSlots(blocks)) {
    const source = slot.source.trim();
    if (slot.kind !== 'image' || source in table || /^https?:\/\//i.test(source)) continue;
    try {
      const bytes = await readImage(folder, source);
      const info = readImageInfo(bytes);
      table[source] = info
        ? {
            href: `data:${info.mime};base64,${Buffer.from(bytes).toString('base64')}`,
            width: info.width,
            height: info.height,
          }
        : null;
    } catch {
      table[source] = null;
    }
  }
  return table;
}

/** 호스트가 그린 문서의 로컬 이미지를 자료로 바꿔 넣는다. 결과 창은 파일을 읽지 못한다 */
async function inlineImages(html: string, document: vscode.Uri): Promise<string> {
  const folder = vscode.Uri.joinPath(document, '..');
  const cache = new Map<string, string | undefined>();
  const tags = html.match(/<img\b[^>]*>/g) ?? [];
  for (const tag of new Set(tags)) {
    const source = (/\sdata-src="([^"]*)"/.exec(tag) ?? /\ssrc="([^"]*)"/.exec(tag))?.[1];
    if (!source || /^(https?:|data:)/i.test(source)) continue;
    if (!cache.has(source)) {
      try {
        const bytes = await readImage(folder, fromAttribute(source));
        const info = readImageInfo(bytes);
        cache.set(
          source,
          info ? `data:${info.mime};base64,${Buffer.from(bytes).toString('base64')}` : undefined,
        );
      } catch {
        cache.set(source, undefined);
      }
    }
    const data = cache.get(source);
    if (data) html = html.split(tag).join(tag.replace(/\ssrc="[^"]*"/, ` src="${data}"`));
  }
  return html;
}

async function write(
  target: vscode.Uri,
  basePath: string,
  result: { svg: string; pngBase64: string; warnings: number },
): Promise<void> {
  await vscode.workspace.fs.writeFile(
    target.with({ path: `${basePath}.svg` }),
    Buffer.from(result.svg, 'utf8'),
  );
  await vscode.workspace.fs.writeFile(
    target.with({ path: `${basePath}.png` }),
    Buffer.from(result.pngBase64, 'base64'),
  );
  const name = basePath.split('/').pop() ?? 'mdv';
  const note = result.warnings > 0 ? ` (경고 ${result.warnings}건)` : '';
  void vscode.window.showInformationMessage(`MDV: ${name}.svg, ${name}.png 저장 완료.${note}`);
}

async function save(
  context: vscode.ExtensionContext,
  block: BlockResult | undefined,
  target: vscode.Uri,
  basePath: string,
): Promise<void> {
  if (!block || block.status !== 'drawn' || !block.svg) {
    const reasons = (block?.warnings ?? []).map((w) => formatWarning(w)).join(' / ');
    void vscode.window.showErrorMessage(
      `MDV: 렌더링 실패. ${reasons || '이미지로 만들 수 있는 블록이 아님.'}`,
    );
    return;
  }
  const svgUri = target.with({ path: `${basePath}.svg` });
  const pngUri = target.with({ path: `${basePath}.png` });
  // SVG 는 결과 창을 거치기 전에 이미 확정되어 있다 (AD-D002)
  await vscode.workspace.fs.writeFile(svgUri, Buffer.from(block.svg, 'utf8'));

  const name = basePath.split('/').pop() ?? 'mdv';
  try {
    const result = await openResultPanel(context, `MDV: ${name}`, {
      type: 'show',
      svg: block.svg,
      width: block.width,
      height: block.height,
      warnings: block.warnings,
    });
    if (result.type !== 'result') throw new Error('결과 창의 응답이 다름');
    await vscode.workspace.fs.writeFile(pngUri, Buffer.from(result.pngBase64, 'base64'));
    const note = block.warnings.length > 0 ? ` (경고 ${block.warnings.length}건)` : '';
    void vscode.window.showInformationMessage(`MDV: ${name}.svg, ${name}.png 저장 완료.${note}`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showWarningMessage(`MDV: SVG 저장 완료, PNG 생성 실패. ${reason}`);
  }
}

export async function buildFile(context: vscode.ExtensionContext): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !editor.document.uri.path.endsWith('.mdv')) {
    void vscode.window.showWarningMessage('MDV: .mdv 파일을 연 상태에서 실행해야 함.');
    return;
  }
  const uri = editor.document.uri;
  const blocks = [{ id: 'file', source: editor.document.getText(), startLine: 1 }];
  const images = await loadImages(blocks, uri);
  const block = render({ blocks, mode: 'standalone', images }).blocks[0];
  await save(context, block, uri, uri.path.replace(/\.mdv$/, ''));
}

export async function saveBlockImage(context: vscode.ExtensionContext): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'markdown') {
    void vscode.window.showWarningMessage('MDV: Markdown 문서를 연 상태에서 실행해야 함.');
    return;
  }
  const uri = editor.document.uri;
  const blocks = findBlocks(editor.document.getText());
  const line = editor.selection.active.line;
  const index = blocks.findIndex((b) => line >= b.open && line <= b.close);
  if (index < 0) {
    void vscode.window.showWarningMessage('MDV: 커서가 mdv 블록 안에 있어야 함.');
    return;
  }
  const base = blockImageName(uri.path, index + 1);
  const name = base.split('/').pop() ?? 'mdv';
  // 결과 창에서 실제 측정값으로 그린다. 칸 안의 Markdown 이 서식대로 들어간다 (ADR-011)
  try {
    const rendered = String(await vscode.commands.executeCommand('markdown.api.render', editor.document));
    const html = await inlineImages(rendered, uri);
    const result = await openResultPanel(context, `MDV: ${name}`, {
      type: 'capture',
      html,
      line: blocks[index]!.startLine,
    });
    if (result.type !== 'result') throw new Error('결과 창의 응답이 다름');
    await write(uri, base, result);
    return;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showWarningMessage(`MDV: 결과 창에서 그리지 못해 추정 측정으로 저장함. ${reason}`);
  }
  // 대신 쓰는 길: 단독 파일처럼 추정 측정으로 그린다
  const images = await loadImages(blocks, uri);
  const result = render({ blocks, mode: 'standalone', document: true, images }).blocks[index];
  await save(context, result, uri, base);
}

/**
 * 문서 변환: Markdown 문서 전체를 HTML 파일 하나로 만든다. 전용 블록은 그림(SVG)으로 들어간다.
 * 원문은 건드리지 않는다. 확장이 붙지 않는 뷰어에서는 이 파일을 본다.
 * 결과 창에서 실제 측정값으로 그리므로 미리보기와 같은 배치다.
 */
/**
 * 같은 문서의 같은 변환본은 한 번에 하나만 만든다. 저장이 잇따르거나 저장과 명령이 겹쳐도
 * 먼저 시작한 변환이 나중 결과를 덮어쓰지 않는다. 기다리는 동안 들어온 요청은 하나로 모인다
 */
const latest = createLatestRunner();

function convert(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<{ name: string; warnings: number }> {
  return latest(`${document.uri.toString()}#html`, () => convertNow(context, document));
}

async function convertNow(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<{ name: string; warnings: number }> {
  const uri = document.uri;
  const target = uri.with({ path: convertedPath(uri.path) });
  const name = target.path.split('/').pop() ?? 'converted.html';
  const rendered = String(await vscode.commands.executeCommand('markdown.api.render', document));
  const html = await inlineImages(rendered, uri);
  const result = await openResultPanel(
    context,
    `MDV: ${name}`,
    { type: 'convert', html },
    { background: true },
  );
  if (result.type !== 'converted') throw new Error('결과 창의 응답이 다름');
  const title = (uri.path.split('/').pop() ?? 'MDV').replace(/\.[^.]+$/, '');
  await vscode.workspace.fs.writeFile(target, Buffer.from(convertedPage(title, result.html), 'utf8'));
  return { name, warnings: result.warnings };
}

/**
 * GitHub용 변환: 블록마다 그림을 `이름-mdv-N.svg`/`.png` 로 저장하고, 블록 자리에 그 참조를 넣은
 * `이름_converted.md` 를 만든다. GitHub 은 Markdown 안의 SVG 를 지우므로 이미지 파일을 참조한다.
 * 결과 창에서 실제 측정값으로 그리므로 칸 안의 Markdown 이 서식대로 들어간다.
 * 원문은 건드리지 않는다. 블록이 줄어도 예전 이미지 파일은 지우지 않는다
 */
function convertToMarkdown(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<{ name: string; figures: number; warnings: number }> {
  return latest(`${document.uri.toString()}#md`, () => markdownNow(context, document));
}

async function markdownNow(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<{ name: string; figures: number; warnings: number }> {
  const uri = document.uri;
  const target = uri.with({ path: convertedPath(uri.path, 'md') });
  const name = target.path.split('/').pop() ?? 'converted.md';
  const text = document.getText();
  const rendered = String(await vscode.commands.executeCommand('markdown.api.render', document));
  const html = await inlineImages(rendered, uri);
  const result = await openResultPanel(
    context,
    `MDV: ${name}`,
    { type: 'figures', html },
    { background: true },
  );
  if (result.type !== 'figures') throw new Error('결과 창의 응답이 다름');
  const { markdown, images } = linkBlockImages(text, uri.path, result.figures);
  for (const { base, figure } of images) {
    await vscode.workspace.fs.writeFile(uri.with({ path: `${base}.svg` }), Buffer.from(figure.svg, 'utf8'));
    // PNG 를 만들지 못한 블록은 SVG 만 쓴다. 결과 창이 경고 줄로 알려 준다
    if (figure.pngBase64)
      await vscode.workspace.fs.writeFile(
        uri.with({ path: `${base}.png` }),
        Buffer.from(figure.pngBase64, 'base64'),
      );
  }
  await vscode.workspace.fs.writeFile(target, Buffer.from(markdown, 'utf8'));
  const warnings = result.lines.length + result.figures.reduce((n, f) => n + f.warnings.length, 0);
  const figures = images.length;
  return { name, figures, warnings };
}

export async function convertDocumentToMarkdown(context: vscode.ExtensionContext): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'markdown') {
    void vscode.window.showWarningMessage('MDV: Markdown 문서를 연 상태에서 실행해야 함.');
    return;
  }
  try {
    const { name, figures, warnings } = await convertToMarkdown(context, editor.document);
    const note = warnings > 0 ? ` (경고 ${warnings}건)` : '';
    void vscode.window.showInformationMessage(
      `MDV: ${name}와 이미지 ${figures}개 저장 완료.${note} 이후에는 문서를 저장할 때마다 다시 만든다.`,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(`MDV: GitHub용 변환 실패. ${reason}`);
  }
}

export async function convertDocument(context: vscode.ExtensionContext): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'markdown') {
    void vscode.window.showWarningMessage('MDV: Markdown 문서를 연 상태에서 실행해야 함.');
    return;
  }
  try {
    const { name, warnings } = await convert(context, editor.document);
    const note = warnings > 0 ? ` (경고 ${warnings}건)` : '';
    void vscode.window.showInformationMessage(
      `MDV: ${name} 저장 완료.${note} 이후에는 문서를 저장할 때마다 다시 만든다.`,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(`MDV: 문서 변환 실패. ${reason}`);
  }
}

/** 변환본이 이미 있는 문서는 저장할 때 변환본을 다시 만든다. 한 번도 변환하지 않은 문서는 그대로 둔다 */
export async function reconvertOnSave(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<void> {
  if (document.languageId !== 'markdown') return;
  const exists = async (format: 'html' | 'md'): Promise<boolean> => {
    try {
      await vscode.workspace.fs.stat(document.uri.with({ path: convertedPath(document.uri.path, format) }));
      return true;
    } catch {
      return false;
    }
  };
  // 두 변환본은 따로 다시 만든다. 결과 창이 겹치지 않게 차례로 한다
  const jobs = [
    ...((await exists('html')) ? [() => convert(context, document)] : []),
    ...((await exists('md')) ? [() => convertToMarkdown(context, document)] : []),
  ];
  for (const job of jobs) {
    try {
      const { name, warnings } = await job();
      vscode.window.setStatusBarMessage(
        `MDV: ${name} 갱신${warnings > 0 ? ` (경고 ${warnings}건)` : ''}`,
        4000,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      void vscode.window.showWarningMessage(`MDV: 변환본을 갱신하지 못함. ${reason}`);
    }
  }
}
