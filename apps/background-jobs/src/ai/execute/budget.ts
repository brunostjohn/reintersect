import { Array } from "effect";

export const EXECUTE_BRIEF_MAX_CHARS = 48_000;
export const EXECUTE_BRIEF_POST_BODY_MAX_CHARS = 20_000;
export const EXECUTE_BRIEF_NOTE_MAX_CHARS = 6000;
export const EXECUTE_BRIEF_MAX_REPLIES = 100;
export const EXECUTE_BRIEF_OPENING_MAX_CHARS = 4000;
export const EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES = 15;
export const EXECUTE_BRIEF_STREAM_WINDOW_MAX_CHARS = 10_000;
export const EXECUTE_BRIEF_STREAM_MESSAGE_MAX_CHARS = 1200;

const PARAGRAPH_SEPARATOR = "\n\n";

export interface TruncatedText {
  readonly text: string;
  readonly truncated: boolean;
}

export const truncateAtParagraph = (text: string, maxChars: number): TruncatedText => {
  if (text.length <= maxChars) return { text, truncated: false };

  const head = text.slice(0, maxChars);
  const boundary = head.lastIndexOf(PARAGRAPH_SEPARATOR);

  return { text: (boundary > 0 ? head.slice(0, boundary) : head).trimEnd(), truncated: true };
};

export interface FitRepliesOptions<Reply> {
  readonly replies: ReadonlyArray<Reply>;
  readonly budget: number;
  readonly measure: (reply: Reply) => number;
}

interface FitState<Reply> {
  readonly shown: ReadonlyArray<Reply>;
  readonly used: number;
  readonly full: boolean;
}

export const fitReplies = <Reply>({ replies, budget, measure }: FitRepliesOptions<Reply>) => {
  const { shown } = Array.reduce(
    replies,
    { shown: [], used: 0, full: false } as FitState<Reply>,
    (state, reply) => {
      if (state.full) return state;

      const size = measure(reply);

      return state.used + size > budget
        ? { ...state, full: true }
        : { shown: Array.append(state.shown, reply), used: state.used + size, full: false };
    },
  );

  return { shown, firstOmitted: Array.get(replies, shown.length) };
};

export const fitNewestReplies = <Reply>({ replies, budget, measure }: FitRepliesOptions<Reply>) =>
  Array.reverse(fitReplies({ replies: Array.reverse(replies), budget, measure }).shown);
