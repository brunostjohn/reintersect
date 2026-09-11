import { cubicBezier } from "./entrance";

export const MESSAGE_STREAM_WORD_STEP_MS = 50;
export const MESSAGE_STREAM_OPACITY_MS = 500;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export interface MessageStreamToken {
  readonly text: string;
  readonly wordIndex: number | null;
}

export const messageStreamTokens = (text: string) =>
  (text.match(/\s+|\S+/gu) ?? []).reduce<{
    readonly tokens: ReadonlyArray<MessageStreamToken>;
    readonly wordIndex: number;
  }>(
    (state, token) => {
      const wordIndex = /\S/u.test(token) ? state.wordIndex : null;

      return {
        tokens: [...state.tokens, { text: token, wordIndex }],
        wordIndex: state.wordIndex + (wordIndex === null ? 0 : 1),
      };
    },
    { tokens: [], wordIndex: 0 },
  ).tokens;

export const messageStreamDuration = (text: string) => {
  const words = messageStreamTokens(text).filter((token) => token.wordIndex !== null).length;
  if (words === 0) return 0;

  return (words - 1) * MESSAGE_STREAM_WORD_STEP_MS + MESSAGE_STREAM_OPACITY_MS;
};

export const messageStreamOpacity = (elapsedMs: number, wordIndex: number) =>
  cubicBezier(
    clamp((elapsedMs - wordIndex * MESSAGE_STREAM_WORD_STEP_MS) / MESSAGE_STREAM_OPACITY_MS),
    { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  );
