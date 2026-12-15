/**
 * Obsidian 어댑터. Obsidian 의 기능을 부르는 코드는 이 패키지에만 있다 (의존 규칙 6).
 * 전용 언어의 코드 블록 처리기, 편집기 문법 완성, 문서 변환 명령을 등록한다.
 *
 * Obsidian 은 블록을 하나씩, 화면에 보일 때 그린다. 한 문서의 블록이 한자리에 모여 있지 않다.
 * 그래서 블록 자리마다 그 블록과, 그 블록이 기대는 블록(문서의 설정과 정의)을 함께 놓고 그 범위만 그린다.
 */
import MarkdownIt from 'markdown-it';
import {
  MarkdownRenderChild,
  MarkdownRenderer,
  MarkdownView,
  Notice,
  Plugin,
  TFile,
  normalizePath,
  type MarkdownPostProcessorContext,
} from 'obsidian';
import { describeBlock, findSlots } from '@mdv/engine';
import {
  convertedPath,
  extendMarkdownIt,
  findBlocks,
  LANGUAGE,
  linkBlockImages,
  readImageInfo,
  type FoundBlock,
} from '@mdv/markdown';
import {
  addPngs,
  captureDocument,
  convertDocument,
  convertedPage,
  createLatestRunner,
  mountAll,
} from '@mdv/web';
import { MdvSuggest } from './completion';

/** 다른 블록이 기대는 블록: 문서의 설정과 정의. 이것들만 함께 놓으면 된다. 판정은 엔진이 한다 */
const isShared = (source: string): boolean => describeBlock(source).shared;

/** 원문에서 짝을 찾지 못한 블록의 id. 줄 번호로 만드는 id(b숫자)와 겹치지 않는다 */
export const UNMATCHED_ID = 'unmatched';

const folderOf = (path: string): string => path.split('/').slice(0, -1).join('/');

export default class MdvPlugin extends Plugin {
  /**
   * 같은 문서의 같은 변환본은 한 번에 하나만 만든다. 도는 동안 들어온 요청은 하나로 모였다가
   * 끝난 뒤 최신 내용으로 한 번 더 돈다. 합류한 요청도 결과를 받으므로 명령을 실행한 쪽이 안내를 띄운다
   */
  private latest = createLatestRunner();
  private timers = new Map<string, number>();

  override onload(): void {
    this.registerEditorSuggest(new MdvSuggest(this.app));
    this.registerMarkdownCodeBlockProcessor(LANGUAGE, (source, el, ctx) => this.draw(source, el, ctx));

    this.addCommand({
      id: 'convert-document',
      name: '문서를 HTML로 변환',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) void this.convert(file, true);
        return true;
      },
    });

    this.addCommand({
      id: 'convert-document-markdown',
      name: '문서를 GitHub용 Markdown으로 변환',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) void this.convertToMarkdown(file, true);
        return true;
      },
    });

    // 변환본이 이미 있는 문서는 바뀔 때 변환본을 다시 만든다. Obsidian 은 적는 동안 계속 저장하므로 잠잠해진 뒤에 한다
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (!(file instanceof TFile) || file.extension !== 'md') return;
        window.clearTimeout(this.timers.get(file.path));
        this.timers.set(
          file.path,
          window.setTimeout(() => {
            // 변환본 자신(이름_converted.md)이 바뀐 것은 원문이 아니다
            if (file.path.endsWith('_converted.md')) return;
            void this.app.vault.adapter.exists(convertedPath(file.path)).then((exists) => {
              if (exists) void this.convert(file, false);
            });
            void this.app.vault.adapter.exists(convertedPath(file.path, 'md')).then((exists) => {
              if (exists) void this.convertToMarkdown(file, false);
            });
          }, 1500),
        );
      }),
    );
  }

  /** 지금 문서의 글. 편집 중이면 아직 저장되지 않은 내용을 쓴다 */
  private async textOf(path: string): Promise<string | undefined> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (view?.file?.path === path) return view.editor.getValue();
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? this.app.vault.cachedRead(file) : undefined;
  }

  private async draw(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const doc = el.ownerDocument;
    // 원래 코드 블록 모양에서 출발한다. 어떤 실패에서도 원문이 코드 블록으로 남는다 (ADR-014)
    const fallback = doc.createElement('pre');
    fallback.createEl('code', { text: source });
    try {
      const text = (await this.textOf(ctx.sourcePath)) ?? '';
      const all = findBlocks(text);
      const at = ctx.getSectionInfo(el)?.lineStart;
      const clean = source.replace(/\n$/, '');
      const own: FoundBlock = all.find((b) => b.open === at && b.source === clean) ??
        all.find((b) => b.source === clean) ?? {
          id: UNMATCHED_ID,
          source: clean,
          startLine: 1,
          open: 0,
          close: 0,
          lead: '',
          rest: '',
        };
      const blocks = [own, ...all.filter((b) => b !== own && isShared(b.source))];
      const slots = findSlots(blocks);

      const root = doc.createElement('div');
      root.className = 'mdv-root';
      const child = new MarkdownRenderChild(root);
      ctx.addChild(child);
      for (const block of blocks) {
        const wrapper = root.createDiv({ cls: 'mdv-block' });
        wrapper.dataset.mdvId = block.id;
        wrapper.dataset.mdvLine = String(block.startLine);
        wrapper.dataset.mdvSource = block.source;
        const shown = wrapper.createDiv({ cls: 'mdv-source' });
        if (block === own) shown.appendChild(fallback);
        // 기대는 블록은 계산에만 쓴다. 제 자리에서 따로 그려지므로 여기서는 보이지 않게 둔다
        else
          wrapper.style.cssText =
            'position: absolute; left: -100000px; top: 0; width: 800px; visibility: hidden;';
        const fragments = wrapper.createDiv({ cls: 'mdv-fragments' });
        fragments.hidden = true;
        for (const slot of slots.filter((s) => s.blockId === block.id)) {
          const fragment = fragments.createDiv();
          fragment.dataset.mdvSlot = slot.slotId;
          fragment.dataset.mdvKind = slot.kind;
          // 칸 안의 Markdown 과 이미지는 Obsidian 이 그린다. 링크, 수식, 테마가 그대로 따라온다
          const markdown =
            slot.kind === 'image' ? `![](<${slot.source.replace(/[<>\n]/g, '')}>)` : slot.source;
          await MarkdownRenderer.render(this.app, markdown, fragment, ctx.sourcePath, child);
        }
      }
      el.replaceChildren(root);
      root.style.position = 'relative';

      // 블록 자리가 화면에 놓여 폭이 생긴 뒤에야 잴 수 있다
      const mount = (): void => {
        if (root.isConnected && root.clientWidth > 0) mountAll(doc, new Set(), root);
      };
      const observer = new ResizeObserver(mount);
      observer.observe(root);
      child.register(() => observer.disconnect());
      mount();
    } catch (error) {
      console.error('[mdv] 그리지 못했다', error);
      el.replaceChildren(fallback);
    }
  }

  /** 문서의 이미지를 자료로 바꿔 넣는다. 변환본 파일 하나로 열리게 한다 */
  private async inlineImages(html: string, folder: string): Promise<string> {
    const tags = new Set(html.match(/<img\b[^>]*>/g) ?? []);
    for (const tag of tags) {
      const source = /\ssrc="([^"]*)"/.exec(tag)?.[1];
      if (!source || /^(https?:|data:|app:)/i.test(source)) continue;
      try {
        const bytes = new Uint8Array(
          await this.app.vault.adapter.readBinary(normalizePath(`${folder}/${decodeURIComponent(source)}`)),
        );
        const info = readImageInfo(bytes);
        if (!info) continue;
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000)
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        html = html
          .split(tag)
          .join(tag.replace(/\ssrc="[^"]*"/, ` src="data:${info.mime};base64,${btoa(binary)}"`));
      } catch {
        // 읽지 못한 이미지는 그대로 둔다. 블록 안의 것은 변환 루틴이 자리만 남기고 알린다
      }
    }
    return html;
  }

  /**
   * 문서 변환 (ADR-024). 문서 옆에 이름_converted.html 을 만든다. 원문은 건드리지 않는다.
   * 본문은 표준 Markdown 으로 바꾼다. Obsidian 만의 표기(`[[링크]]`, `![[넣기]]`)는 글자 그대로 남는다.
   * announce: 명령으로 실행했는가. 자동으로 다시 만들 때는 성공 안내를 띄우지 않는다
   */
  private async convert(file: TFile, announce: boolean): Promise<void> {
    try {
      const { target, warnings } = await this.latest(file.path, () => this.htmlNow(file));
      if (announce) {
        const note = warnings > 0 ? ` (경고 ${warnings}건)` : '';
        new Notice(`MDV: ${target} 저장 완료.${note} 이후에는 문서가 바뀔 때마다 다시 만든다.`);
      }
    } catch (error) {
      new Notice(`MDV: 문서 변환 실패. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async htmlNow(file: TFile): Promise<{ target: string; warnings: number }> {
    const text = (await this.textOf(file.path)) ?? '';
    const md = extendMarkdownIt(new MarkdownIt({ html: true, linkify: true }));
    const html = await this.inlineImages(md.render(text), folderOf(file.path));
    const result = await convertDocument(document, html);
    const target = convertedPath(file.path);
    await this.app.vault.adapter.write(target, convertedPage(file.basename, result.html));
    return { target, warnings: result.warnings };
  }

  /**
   * GitHub용 변환: 블록마다 그림을 `이름-mdv-N.svg`/`.png` 로 저장하고, 블록 자리에 그 참조를 넣은
   * `이름_converted.md` 를 만든다. 원문은 건드리지 않는다. 블록이 줄어도 예전 이미지 파일은 지우지 않는다.
   * 칸 안의 Markdown 은 표준 Markdown 으로 그린다. Obsidian 만의 표기(`[[링크]]`)는 글자 그대로 남는다
   */
  private async convertToMarkdown(file: TFile, announce: boolean): Promise<void> {
    try {
      const { target, figures, warnings } = await this.latest(`${file.path}#md`, () =>
        this.markdownNow(file),
      );
      if (announce) {
        const note = warnings > 0 ? ` (경고 ${warnings}건)` : '';
        new Notice(
          `MDV: ${target}와 이미지 ${figures}개 저장 완료.${note} 이후에는 문서가 바뀔 때마다 다시 만든다.`,
        );
      }
    } catch (error) {
      new Notice(`MDV: GitHub용 변환 실패. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async markdownNow(file: TFile): Promise<{ target: string; figures: number; warnings: number }> {
    const text = (await this.textOf(file.path)) ?? '';
    const md = extendMarkdownIt(new MarkdownIt({ html: true, linkify: true }));
    const html = await this.inlineImages(md.render(text), folderOf(file.path));
    const captured = await captureDocument(document, html);
    // PNG 를 만들지 못한 블록은 SVG 만 쓰고 경고 줄로 알린다. 변환은 끝까지 간다
    const { figures, lines } = await addPngs(captured.figures);
    const { markdown, images } = linkBlockImages(text, file.path, figures);
    for (const { base, figure } of images) {
      await this.app.vault.adapter.write(`${base}.svg`, figure.svg);
      if (!figure.pngBase64) continue;
      const bytes = Uint8Array.from(atob(figure.pngBase64), (c) => c.charCodeAt(0));
      await this.app.vault.adapter.writeBinary(`${base}.png`, bytes.buffer);
    }
    const target = convertedPath(file.path, 'md');
    await this.app.vault.adapter.write(target, markdown);
    const warnings =
      captured.lines.length + lines.length + figures.reduce((n, f) => n + f.warnings.length, 0);
    return { target, figures: images.length, warnings };
  }
}
