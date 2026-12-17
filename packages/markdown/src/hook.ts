/**
 * 미리보기 연결부. 호스트에 끼어드는 유일한 지점이다 (ADR-014).
 * 전용 언어일 때만 반응하고, 원래 코드 블록의 출력을 그대로 감싼다.
 * 어떤 실패에서도 원래 처리로 돌아간다.
 */
import { findSlots, type SlotSource } from '@mdv/engine';

export const LANGUAGE = 'mdv';

interface FenceToken {
  type: string;
  info: string;
  content: string;
  map: [number, number] | null;
}

type FenceRule = (tokens: FenceToken[], idx: number, options: unknown, env: unknown, self: unknown) => string;

export interface MarkdownItLike {
  renderer: { rules: { fence?: FenceRule } };
  render(source: string, env?: unknown): string;
}

function attr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '&#10;');
}

const isOurs = (token: FenceToken): boolean =>
  token.type === 'fence' && token.info.trim().split(/\s+/)[0] === LANGUAGE;
const idOf = (token: FenceToken): string => `b${token.map ? token.map[0] : -1}`;
/** 내용 첫 줄의 문서 기준 줄 번호 (1부터). 울타리 줄 다음 줄이다 */
const startLineOf = (token: FenceToken): number => (token.map ? token.map[0] + 2 : 0);

export interface HookOptions {
  /**
   * 호스트가 그린 조각(HTML)을 칸에 놓기 전에 손본다.
   * 호스트가 조각 안에 넣는 표식은 호스트마다 다르므로 어댑터가 넘긴다. 여기서는 호스트를 모른다 (의존 규칙 2)
   */
  cleanFragment?: (html: string) => string;
  /** 칸에서 사용할 문서 위치 등 호스트 정보만 선택한다. */
  createFragmentEnv?: (hostEnv: unknown) => Record<string, unknown>;
}

// 본문에서 이미 해석한 참조는 읽을 수 있지만, 추가와 수정은 이 칸에서만 유효하다.
function fragmentEnv(host: unknown, hook: HookOptions): Record<string, unknown> {
  const env = { ...hook.createFragmentEnv?.(host) };
  const references = (host as { references?: Record<string, object> } | null)?.references;
  if (references) {
    env.references = Object.fromEntries(
      Object.entries(references).map(([key, entry]) => [key, { ...entry }]),
    );
  }
  return env;
}

const registered = new WeakSet<MarkdownItLike>();

export function extendMarkdownIt<T extends MarkdownItLike>(md: T, hook: HookOptions = {}): T {
  if (registered.has(md)) return md;
  const clean = hook.cleanFragment ?? ((html: string): string => html);
  const original = md.renderer.rules.fence;
  if (!original) return md;

  // 사용 블록의 빈자리는 정의 블록과 합쳐야 알 수 있다. 문서의 전용 블록을 한 번에 본다
  const perDocument = new WeakMap<FenceToken[], SlotSource[]>();
  const slotsOf = (tokens: FenceToken[]): SlotSource[] => {
    let slots = perDocument.get(tokens);
    if (!slots) {
      slots = findSlots(
        tokens.filter(isOurs).map((t) => ({ id: idOf(t), source: t.content, startLine: startLineOf(t) })),
      );
      perDocument.set(tokens, slots);
    }
    return slots;
  };

  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const fallback = original(tokens, idx, options, env, self);
    const token = tokens[idx];
    if (!token || !isOurs(token)) return fallback;

    try {
      const id = idOf(token);
      const startLine = startLineOf(token);
      const fragments = slotsOf(tokens)
        .filter((slot) => slot.blockId === id)
        .map((slot) => {
          // 이미지도 호스트의 Markdown 처리에 맡긴다. 경로 해석과 보안 정책을 호스트가 적용한다
          const source = slot.kind === 'image' ? `![](<${slot.source.replace(/[<>\n]/g, '')}>)` : slot.source;
          return `<div data-mdv-slot="${attr(slot.slotId)}" data-mdv-kind="${slot.kind}">${clean(md.render(source, fragmentEnv(env, hook)))}</div>`;
        })
        .join('');
      return (
        `<div class="mdv-block" data-mdv-id="${attr(id)}" data-mdv-line="${startLine}" data-mdv-source="${attr(token.content)}">` +
        `<div class="mdv-source">${fallback}</div>` +
        `<div class="mdv-fragments" hidden>${fragments}</div>` +
        `</div>\n`
      );
    } catch {
      return fallback;
    }
  };
  registered.add(md);
  return md;
}
