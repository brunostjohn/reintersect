import type { InlineMark } from "./types.ts";
import { Array, Data, Option, Order } from "effect";
import {
  codeSpan,
  discordUrl,
  escapeDiscordInline,
  isUrlLikeLabel,
  ZERO_WIDTH_SPACE,
} from "./markdown.ts";

export type InlineSegment = Data.TaggedEnum<{
  Text: { readonly text: string; readonly marks: ReadonlyArray<InlineMark> };
  Code: { readonly text: string; readonly marks: ReadonlyArray<InlineMark> };
  Token: {
    readonly markdown: string;
    readonly marks: ReadonlyArray<InlineMark>;
    readonly userId: Option.Option<string>;
  };
  Break: Record<never, never>;
}>;

export const InlineSegment = Data.taggedEnum<InlineSegment>();

export const STRIKE: InlineMark = { key: "strike", rank: 1, open: "~~", close: "~~" };
export const UNDERLINE: InlineMark = { key: "underline", rank: 2, open: "__", close: "__" };
export const BOLD: InlineMark = { key: "bold", rank: 3, open: "**", close: "**" };
export const ITALIC: InlineMark = { key: "italic", rank: 4, open: "*", close: "*" };

export const linkMark = (url: string): InlineMark => ({
  key: `link:${url}`,
  rank: 0,
  open: "[",
  close: `](<${url}>)`,
});

const byRank = Order.mapInput(Order.number, (mark: InlineMark) => mark.rank);

const DELIMITERS = "*_~";

const WHITESPACE_EDGES = /^(\s*)([\s\S]*?)(\s*)$/u;

const WORDS = /\s*\S+\s*/gu;

const hasMark = (marks: ReadonlyArray<InlineMark>, mark: InlineMark) =>
  Array.some(marks, ({ key }) => key === mark.key);

const sameMarks = (left: ReadonlyArray<InlineMark>, right: ReadonlyArray<InlineMark>) =>
  left.length === right.length &&
  Array.every(left, (mark, index) => mark.key === right[index]?.key);

export const sortMarks = (marks: ReadonlyArray<InlineMark>) => Array.sort(marks, byRank);

export const textSegment = (text: string, marks: ReadonlyArray<InlineMark> = []) =>
  InlineSegment.Text({ text, marks });

interface LinkedSegmentOptions {
  readonly label: string;
  readonly url: string;
  readonly marks?: ReadonlyArray<InlineMark>;
}

export const linkedSegment = ({ label, url, marks = [] }: LinkedSegmentOptions) =>
  Option.match(discordUrl(url), {
    onNone: () => textSegment(label, marks),
    onSome: (safe) =>
      isUrlLikeLabel(label, safe)
        ? InlineSegment.Token({ markdown: `<${safe}>`, marks, userId: Option.none() })
        : textSegment(label, sortMarks([linkMark(safe), ...marks])),
  });

export const withBold = (segment: InlineSegment) =>
  InlineSegment.$match(segment, {
    Text: (text) => InlineSegment.Text({ ...text, marks: sortMarks([...text.marks, BOLD]) }),
    Code: (code) => InlineSegment.Code({ ...code, marks: sortMarks([...code.marks, BOLD]) }),
    Token: (token) => token,
    Break: (lineBreak) => lineBreak,
  });

interface PendingCode {
  readonly text: string;
  readonly marks: ReadonlyArray<InlineMark>;
}

interface Serialized {
  readonly out: string;
  readonly active: ReadonlyArray<InlineMark>;
  readonly pending: string;
  readonly code: Option.Option<PendingCode>;
}

const EMPTY_SERIALIZED: Serialized = { out: "", active: [], pending: "", code: Option.none() };

const closers = (marks: ReadonlyArray<InlineMark>) =>
  Array.join(
    Array.map(Array.reverse(marks), ({ close }) => close),
    "",
  );

const touches = (left: string, right: string) =>
  left.length > 0 && right.length > 0 && left.at(-1) === right[0] && DELIMITERS.includes(right[0]);

interface EmitOptions {
  readonly state: Serialized;
  readonly marks: ReadonlyArray<InlineMark>;
  readonly lead: string;
  readonly body: string;
  readonly trail: string;
}

const emit = ({ state, marks, lead, body, trail }: EmitOptions): Serialized => {
  const closeFrom = Option.getOrElse(
    Array.findFirstIndex(state.active, (mark) => !hasMark(marks, mark)),
    () => state.active.length,
  );
  const kept = Array.take(state.active, closeFrom);
  const opened = Array.filter(marks, (mark) => !hasMark(kept, mark));
  const closing = closers(Array.drop(state.active, closeFrom));
  const spacing = `${state.pending}${lead}`;
  const opening = Array.join(
    Array.map(opened, ({ open }) => open),
    "",
  );
  const guard = spacing.length === 0 && touches(closing, opening) ? ZERO_WIDTH_SPACE : "";

  return {
    ...state,
    out: `${state.out}${closing}${guard}${spacing}${opening}${body}`,
    active: [...kept, ...opened],
    pending: trail,
  };
};

const flushCode = (state: Serialized) =>
  Option.match(state.code, {
    onNone: () => state,
    onSome: ({ text, marks }) => ({
      ...emit({ state, marks, lead: "", body: codeSpan(text), trail: "" }),
      code: Option.none(),
    }),
  });

const placeCode = (state: Serialized, code: PendingCode) =>
  Option.match(
    Option.filter(state.code, ({ marks }) => sameMarks(marks, code.marks)),
    {
      onNone: () => ({ ...flushCode(state), code: Option.some(code) }),
      onSome: (open) => ({
        ...state,
        code: Option.some({ text: `${open.text}${code.text}`, marks: open.marks }),
      }),
    },
  );

const placeText = (state: Serialized, text: string, marks: ReadonlyArray<InlineMark>) => {
  const [, lead = "", core = "", trail = ""] = WHITESPACE_EDGES.exec(text) ?? [];

  return core.length === 0
    ? { ...state, pending: `${state.pending}${text}` }
    : emit({ state, marks, lead, body: escapeDiscordInline(core), trail });
};

const place = (state: Serialized, segment: InlineSegment) =>
  InlineSegment.$match(segment, {
    Text: ({ text, marks }) => placeText(flushCode(state), text, marks),
    Code: ({ text, marks }) => (text.length === 0 ? state : placeCode(state, { text, marks })),
    Token: ({ markdown, marks }) =>
      emit({ state: flushCode(state), marks, lead: "", body: markdown, trail: "" }),
    Break: () => {
      const flushed = flushCode(state);

      return {
        ...flushed,
        out: `${flushed.out}${closers(flushed.active)}\n`,
        active: [],
        pending: "",
      };
    },
  });

export const renderSegments = (segments: ReadonlyArray<InlineSegment>) => {
  const state = flushCode(Array.reduce(segments, EMPTY_SERIALIZED, place));

  return `${state.out}${closers(state.active)}`;
};

export const hasVisibleSegment = (segments: ReadonlyArray<InlineSegment>) =>
  Array.some(segments, (segment) =>
    InlineSegment.$match(segment, {
      Text: ({ text }) => text.trim().length > 0,
      Code: ({ text }) => text.length > 0,
      Token: () => true,
      Break: () => false,
    }),
  );

const splitWords = (text: string) =>
  Option.match(Option.fromNullable(text.match(WORDS)), {
    onNone: () => [text],
    onSome: (words) => Array.fromIterable(words),
  });

export const segmentWords = (segments: ReadonlyArray<InlineSegment>) =>
  Array.flatMap(segments, (segment) =>
    InlineSegment.$match(segment, {
      Text: ({ text, marks }) =>
        Array.map(splitWords(text), (word) => InlineSegment.Text({ text: word, marks })),
      Code: ({ text, marks }) =>
        Array.map(splitWords(text), (word) => InlineSegment.Code({ text: word, marks })),
      Token: () => [segment],
      Break: () => [segment],
    }),
  );

export const segmentUserIds = (segments: ReadonlyArray<InlineSegment>) =>
  Array.filterMap(segments, (segment) =>
    segment._tag === "Token" ? segment.userId : Option.none(),
  );
