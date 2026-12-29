/**
 * Obsidian 어댑터. Obsidian 의 기능을 부르는 코드는 이 패키지에만 있다 (의존 규칙 6).
 * 전용 언어의 코드 블록 처리기, 편집기 문법 완성과 진단 표시, 문서 변환 명령을 등록한다.
 *
 * Obsidian 은 블록을 하나씩, 화면에 보일 때 그린다. 한 문서의 블록이 한자리에 모여 있지 않다.
 * 그래서 블록 자리마다 그 블록과, 그 블록이 기대는 블록(문서의 설정과 정의)을 함께 놓고 그 범위만 그린다.
 */
import { describeBlock } from '@mdv/engine';
import MarkdownIt from 'markdown-it';
import { MarkdownView, Notice, Plugin, TFile, normalizePath } from 'obsidian';
import {
  blockImageName,
  convertedPath,
  extendMarkdownIt,
  findBlocks,
  fromAttribute,
  imageNames,
  LANGUAGE,
  linkBlockImages,
  readImageInfo,
} from '@mdv/markdown';
import {
  addPngs,
  captureDocument,
  convertDocument,
  convertedPage,
  createLatestRunner,
  type BlockFigure,
} from '@mdv/web';
import { HiddenBlocks } from './hidden';
import { MdvSuggest } from './completion';
import { mdvLint } from './lint';
import { folderOf, Refresh } from './refresh';
export { UNMATCHED_ID } from './view';

/** 블록에 저장할 그림이 없는 까닭. 경고가 있어도 그림이 없는 까닭은 따로일 수 있다 */
function noFigureReason(source: string, figure: BlockFigure | undefined): string {
  if (!figure) return 'HTML 안처럼 블록으로 그려지지 않는 자리에 있음.';
  // 설정 블록은 틀린 줄이 있으면 failed 가 되지만, 고쳐도 그림은 없다
  if (figure.status === 'failed' && describeBlock(source).role !== 'config')
    return figure.warnings.join(' / ');
  return '설정, 숨긴 정의, 도움말 블록에는 그림이 없음.';
}

export default class MdvPlugin extends Plugin {
  /**
   * 같은 문서의 같은 변환본은 한 번에 하나만 만든다. 도는 동안 들어온 요청은 하나로 모였다가
   * 끝난 뒤 최신 내용으로 한 번 더 돈다. 합류한 요청도 결과를 받으므로 명령을 실행한 쪽이 안내를 띄운다
   */
  private latest = createLatestRunner();
  private timers = new Map<string, number>();
  /** 노트마다, 이미지 파일을 쓰는 일 가운데 마지막 것이 끝나는 때 */
  private turns = new Map<string, Promise<unknown>>();

  override onload(): void {
    this.registerEditorSuggest(new MdvSuggest(this.app));
    this.registerEditorExtension(mdvLint());
    const refresh = new Refresh(this.app, (path, saved) => this.textOf(path, saved), new HiddenBlocks(this));
    this.registerMarkdownCodeBlockProcessor(LANGUAGE, (source, el, ctx) => refresh.add(source, el, ctx));
    this.registerEvent(
      this.app.workspace.on('editor-change', (editor, info) => {
        if (info.file?.extension === 'md') refresh.edit(info.file.path, editor);
      }),
    );
    const cancelConversion = (path: string): void => {
      window.clearTimeout(this.timers.get(path));
      this.timers.delete(path);
    };
    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        cancelConversion(oldPath);
        if (file instanceof TFile && file.extension === 'md') refresh.rename(oldPath, file.path);
        else refresh.close(oldPath);
      }),
    );
    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        cancelConversion(file.path);
        refresh.close(file.path);
      }),
    );
    this.register(() => {
      refresh.dispose();
      for (const timer of this.timers.values()) window.clearTimeout(timer);
      this.timers.clear();
    });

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

    // 편집 화면에서만 목록에 나온다. 읽기 화면에는 커서가 없다
    this.addCommand({
      id: 'save-block-image',
      name: '커서가 있는 블록을 이미지로 저장',
      editorCheckCallback: (checking, editor, { file }) => {
        if (file?.extension !== 'md') return false;
        if (!checking) void this.saveBlockImage(file, editor.getValue(), editor.getCursor().line);
        return true;
      },
    });

    // 변환본이 이미 있는 문서는 바뀔 때 변환본을 다시 만든다. Obsidian 은 적는 동안 계속 저장하므로 잠잠해진 뒤에 한다
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (!(file instanceof TFile) || file.extension !== 'md') return;
        refresh.saved(file.path);
        window.clearTimeout(this.timers.get(file.path));
        this.timers.set(
          file.path,
          window.setTimeout(() => {
            this.timers.delete(file.path);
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

  /** 지금 문서의 글. 편집 중이면 아직 저장되지 않은 내용을 쓴다. 다른 탭이나 창에서 편집 중인 것도 본다 */
  private async textOf(path: string, saved = false): Promise<string | undefined> {
    if (!saved) {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (view?.file?.path === path) return view.editor.getValue();
      const [typed] = this.typedIn(path);
      if (typed !== undefined) return typed;
    }
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const text = await this.app.vault.cachedRead(file);
    // 늦게 끝난 저장으로 아직 저장하지 않은 입력을 덮지 않는다
    if (saved && this.typedIn(path).some((typed) => typed !== text)) return;
    return text;
  }

  /** 그 노트를 편집 화면으로 연 곳마다, 편집기의 글 */
  private typedIn(path: string): string[] {
    return this.app.workspace
      .getLeavesOfType('markdown')
      .map(({ view }) => view)
      .filter((view): view is MarkdownView => view instanceof MarkdownView)
      .filter((view) => view.file?.path === path && view.getMode() === 'source')
      .map((view) => view.editor.getValue());
  }

  /** 문서에 적힌 이미지 경로의 파일을 읽는다. 찾지 못하면 예외가 난다 */
  private async readImage(folder: string, source: string): Promise<Uint8Array> {
    let failure: unknown;
    for (const name of imageNames(source)) {
      try {
        return new Uint8Array(await this.app.vault.adapter.readBinary(normalizePath(`${folder}/${name}`)));
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }

  /** 문서의 이미지를 자료로 바꿔 넣는다. 변환본 파일 하나로 열리게 한다 */
  private async inlineImages(html: string, folder: string): Promise<string> {
    const tags = new Set(html.match(/<img\b[^>]*>/g) ?? []);
    for (const tag of tags) {
      const source = /\ssrc="([^"]*)"/.exec(tag)?.[1];
      if (!source || /^(https?:|data:|app:)/i.test(source)) continue;
      try {
        const bytes = await this.readImage(folder, fromAttribute(source));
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
        this.inTurn(file.path, () => this.markdownNow(file)),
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
    // PNG 를 만들지 못한 블록은 SVG 만 쓰고 경고 줄로 알린다. 변환은 끝까지 간다
    const { figures, lines } = await addPngs(await this.capture(file, text));
    const { markdown, images } = linkBlockImages(text, file.path, figures);
    for (const { base, figure } of images) await this.writeImage(base, figure);
    const target = convertedPath(file.path, 'md');
    await this.app.vault.adapter.write(target, markdown);
    const warnings = lines.length + figures.reduce((n, f) => n + f.warnings.length, 0);
    return { target, figures: images.length, warnings };
  }

  /**
   * 커서가 있는 블록 하나를 `이름-mdv-N.svg`/`.png` 로 저장한다. 그림과 이름은 GitHub용 변환과 같고, 있던 파일은 덮어쓴다.
   * text: 편집기의 글. 아직 저장하지 않은 편집도 들어간다. line: 커서의 줄 (0부터)
   */
  private async saveBlockImage(file: TFile, text: string, line: number): Promise<void> {
    const blocks = findBlocks(text);
    const index = blocks.findIndex((b) => line >= b.open && line <= b.close);
    if (index < 0) {
      new Notice('MDV: 커서가 mdv 블록 안에 있어야 함.');
      return;
    }
    const base = blockImageName(file.path, index + 1);
    try {
      const saveNow = async (): Promise<void> => {
        // 정의와 설정, 이름 참조가 다른 블록에 있을 수 있어 문서의 블록을 함께 그리고, 그 블록만 파일로 만든다
        const captured = await this.capture(file, text);
        const figure = captured.find((f) => f.line === blocks[index]!.startLine);
        if (!figure?.svg) {
          new Notice(`MDV: 이미지를 만들 수 없음. ${noFigureReason(blocks[index]!.source, figure)}`);
          return;
        }
        const { figures, lines } = await addPngs([figure]);
        await this.writeImage(base, { ...figures[0]!, svg: figure.svg });
        const name = base.split('/').pop()!;
        const note = figure.warnings.length > 0 ? ` (경고 ${figure.warnings.length}건)` : '';
        new Notice(
          lines.length > 0
            ? `MDV: ${name}.svg 저장 완료, PNG 생성 실패.${note} ${lines.join(' ')}`
            : `MDV: ${name}.svg, ${name}.png 저장 완료.${note}`,
        );
      };
      await this.latest(`${base}#image`, () => this.inTurn(file.path, saveNow));
    } catch (error) {
      new Notice(`MDV: 블록 이미지 저장 실패. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * 한 노트의 이미지 파일을 쓰는 일(GitHub용 변환, 블록 이미지 저장)을 들어온 차례대로 하나씩 한다.
   * 함께 돌면 먼저 글을 읽은 변환이, 나중에 저장한 그림을 옛 그림으로 덮는다.
   * latest 에 같은 key 를 주면 기다리던 일이 나중 것으로 바뀌어 하나가 사라지므로 따로 둔다
   */
  private inTurn<T>(path: string, job: () => Promise<T>): Promise<T> {
    const run = (this.turns.get(path) ?? Promise.resolve()).then(job);
    const done = run
      .catch(() => undefined) // 앞의 일이 실패해도 다음 일은 한다
      .then(() => {
        if (this.turns.get(path) === done) this.turns.delete(path);
      });
    this.turns.set(path, done);
    return run;
  }

  /** 문서의 블록마다 파일로 저장할 그림을 만든다 */
  private async capture(file: TFile, text: string): Promise<BlockFigure[]> {
    const md = extendMarkdownIt(new MarkdownIt({ html: true, linkify: true }));
    return captureDocument(document, await this.inlineImages(md.render(text), folderOf(file.path)));
  }

  /** 그림 하나를 SVG 와 PNG 파일로 쓴다. PNG 를 만들지 못했으면 SVG 만 쓴다 */
  private async writeImage(base: string, figure: { svg: string; pngBase64?: string }): Promise<void> {
    await this.app.vault.adapter.write(`${base}.svg`, figure.svg);
    if (!figure.pngBase64) return;
    const bytes = Uint8Array.from(atob(figure.pngBase64), (c) => c.charCodeAt(0));
    await this.app.vault.adapter.writeBinary(`${base}.png`, bytes.buffer);
  }
}
