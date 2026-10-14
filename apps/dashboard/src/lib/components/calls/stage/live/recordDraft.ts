import type { JSONContent } from "@tiptap/core";
import type { CallTranscriptLine } from "$lib/components/calls/types";
import { groupTranscriptSegments } from "@reintersect/calls";
import {
  CALL_QUOTE_MAX_SEGMENT_SPAN,
  type CallQuoteTurn,
  makeCallQuoteNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, pipe } from "effect";
import { REWIND_WINDOW_MS } from "$lib/components/calls/room/transcriptBuffer";

const WORD_SPLIT_PATTERN = /\s+/u;

export interface RecordWord {
  readonly index: number;
  readonly text: string;
}

export interface RecordSegment {
  readonly seq: number;
  readonly participantId: string;
  readonly name: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly words: readonly RecordWord[];
}

export interface RecordTurn {
  readonly key: string;
  readonly name: string;
  readonly startMs: number;
  readonly segments: readonly RecordSegment[];
  readonly words: readonly RecordWord[];
}

export interface RecordDraft {
  readonly segments: readonly RecordSegment[];
  readonly turns: readonly RecordTurn[];
  readonly wordCount: number;
}

export interface RecordTrim {
  readonly start: number;
  readonly end: number;
}

export type RecordEdge = keyof RecordTrim;

export interface RecordQuoteTarget {
  readonly callId: string;
  readonly postId: string | null;
  readonly timelineOriginMs: number | null;
}

export const EMPTY_RECORD_DRAFT: RecordDraft = { segments: [], turns: [], wordCount: 0 };

const bySeq = Order.mapInput(Order.number, (line: CallTranscriptLine) => line.seq);

const isQuotable = (line: CallTranscriptLine) => line.final && line.seq >= 0;

const trailingRun = (finals: readonly CallTranscriptLine[]) =>
  pipe(
    Array.last(finals),
    Option.match({
      onNone: () => [],
      onSome: (newest) => {
        const seqs = new Set(Array.map(finals, ({ seq }) => seq));
        const floor = Math.max(newest.seq - CALL_QUOTE_MAX_SEGMENT_SPAN, 0);
        const newestMissing = Array.findFirst(
          Array.reverse(Array.range(floor, newest.seq)),
          (seq) => !seqs.has(seq),
        );
        const fromSeq = Option.match(newestMissing, {
          onNone: () => floor,
          onSome: (missing) => missing + 1,
        });

        return Array.filter(finals, ({ seq }) => seq >= fromSeq);
      },
    }),
  );

const toTurns = (segments: readonly RecordSegment[]) =>
  Array.map(
    groupTranscriptSegments(segments),
    (turn): RecordTurn => ({
      key: `${turn.segments[0]?.seq ?? turn.startMs}`,
      name: turn.segments[0]?.name ?? "",
      startMs: turn.startMs,
      segments: turn.segments,
      words: Array.flatMap(turn.segments, ({ words }) => words),
    }),
  );

export const buildRecordDraft = (
  lines: readonly CallTranscriptLine[],
  windowMs = REWIND_WINDOW_MS,
) => {
  const finals = pipe(
    lines,
    Array.filter(isQuotable),
    Array.dedupeWith((left, right) => left.seq === right.seq),
    Array.sort(bySeq),
  );
  const horizonMs =
    Array.reduce(finals, Number.NEGATIVE_INFINITY, (newest, line) => Math.max(newest, line.endMs)) -
    windowMs;
  const run = trailingRun(finals);
  const firstRecent = Array.findFirstIndex(run, (line) => line.endMs > horizonMs);
  const recent = Option.match(firstRecent, {
    onNone: () => [],
    onSome: (index) => Array.drop(run, index),
  });

  const segments = Array.reduce(recent, Array.empty<RecordSegment>(), (built, line) => {
    const offset = Array.reduce(built, 0, (count, { words }) => count + words.length);
    const words = pipe(
      line.text.trim().split(WORD_SPLIT_PATTERN),
      Array.filter((word) => word.length > 0),
      Array.map((text, index): RecordWord => ({ index: offset + index, text })),
    );

    return words.length === 0
      ? built
      : [
          ...built,
          {
            seq: line.seq,
            participantId: line.participantIdentity,
            name: line.name,
            startMs: line.startMs,
            endMs: line.endMs,
            text: line.text,
            words,
          },
        ];
  });
  const wordCount = Array.reduce(segments, 0, (count, { words }) => count + words.length);

  return { segments, turns: toTurns(segments), wordCount };
};

export const fullTrim = (draft: RecordDraft) => ({
  start: 0,
  end: Math.max(draft.wordCount - 1, 0),
});

interface MoveTrimOptions {
  readonly trim: RecordTrim;
  readonly edge: RecordEdge;
  readonly to: number;
  readonly wordCount: number;
}

export const moveTrim = ({ trim, edge, to, wordCount }: MoveTrimOptions): RecordTrim => {
  const last = Math.max(wordCount - 1, 0);

  return edge === "start"
    ? { ...trim, start: Math.min(Math.max(to, 0), trim.end) }
    : { ...trim, end: Math.max(Math.min(to, last), trim.start) };
};

export const isKept = (trim: RecordTrim, word: RecordWord) =>
  word.index >= trim.start && word.index <= trim.end;

export const isTrimmed = (draft: RecordDraft, trim: RecordTrim) =>
  trim.start > 0 || trim.end < draft.wordCount - 1;

const keptSegments = (draft: RecordDraft, trim: RecordTrim) =>
  Array.filterMap(draft.segments, (segment) => {
    const words = Array.filter(segment.words, (word) => isKept(trim, word));

    return words.length === 0 ? Option.none() : Option.some({ ...segment, words });
  });

export const keptQuote = (draft: RecordDraft, trim: RecordTrim) => {
  const segments = keptSegments(draft, trim);
  const turns = Array.map(
    groupTranscriptSegments(segments),
    (turn): CallQuoteTurn => ({
      name: turn.segments[0]?.name ?? "",
      text: pipe(
        Array.flatMap(turn.segments, ({ words }) => words),
        Array.map(({ text }) => text),
        Array.join(" "),
      ),
    }),
  );

  return { segments, turns };
};

export const keptStartMs = (draft: RecordDraft, trim: RecordTrim) =>
  pipe(
    Array.head(keptSegments(draft, trim)),
    Option.map(({ startMs }) => startMs),
  );

interface RecordQuoteOptions {
  readonly draft: RecordDraft;
  readonly trim: RecordTrim;
  readonly target: RecordQuoteTarget;
}

export const recordQuoteNode = ({ draft, trim, target }: RecordQuoteOptions) => {
  const { segments, turns } = keptQuote(draft, trim);
  const origin = target.timelineOriginMs;

  return Option.gen(function* () {
    const first = yield* Array.head(segments);
    const last = yield* Array.last(segments);

    const nonEmptyTurns = yield* Array.match(turns, {
      onEmpty: () => Option.none(),
      onNonEmpty: (kept) => Option.some(kept),
    });

    const spokenAt = yield* Option.fromNullable(origin).pipe(
      Option.map((originMs) => Math.round(originMs + first.startMs)),
    );

    return makeCallQuoteNode({
      source: {
        kind: "call",
        id: target.callId,
        postId: target.postId,
        fromSeq: first.seq,
        toSeq: last.seq,
        startMs: first.startMs,
        spokenAt,
      },
      turns: nonEmptyTurns,
    });
  });
};

export const quoteDocument = (node: JSONContent): JSONContent => ({
  type: "doc",
  content: [node],
});
