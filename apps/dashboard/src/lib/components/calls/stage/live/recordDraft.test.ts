import type { CallTranscriptLine } from "$lib/components/calls/types";
import { callQuoteTurns, decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  buildRecordDraft,
  fullTrim,
  isTrimmed,
  keptQuote,
  moveTrim,
  quoteDocument,
  recordQuoteNode,
} from "./recordDraft";

const GRACE = { participantIdentity: "member:grace", name: "Grace Hopper" };
const PRIYA = { participantIdentity: "guest:priya", name: "Priya from Northwind" };
const ALAN = { participantIdentity: "member:alan", name: "Alan Turing" };

interface LineInit {
  readonly seq: number;
  readonly speaker: typeof GRACE;
  readonly startMs: number;
  readonly text: string;
  readonly final?: boolean;
}

const line = ({ seq, speaker, startMs, text, final = true }: LineInit): CallTranscriptLine => ({
  id: `segment-${seq}-${startMs}`,
  seq,
  ...speaker,
  startMs,
  endMs: startMs + 1500,
  text,
  final,
});

const TARGET = { callId: "call-1", postId: "post-1", timelineOriginMs: 1_000_000 };

const THREE_SPEAKERS = [
  line({ seq: 4, speaker: GRACE, startMs: 100_000, text: "So we agree:" }),
  line({ seq: 5, speaker: GRACE, startMs: 101_600, text: "no launch before the audit." }),
  line({ seq: 6, speaker: PRIYA, startMs: 104_000, text: "Northwind can live with that." }),
  line({ seq: 7, speaker: ALAN, startMs: 106_000, text: "I'll book the auditors today." }),
];

const turnsOf = (lines: readonly CallTranscriptLine[]) => {
  const draft = buildRecordDraft(lines);

  return keptQuote(draft, fullTrim(draft)).turns;
};

describe("buildRecordDraft", () => {
  it("groups the last 20 seconds of finals into attributed turns", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);

    expect(draft.turns.map(({ name }) => name)).toEqual([
      "Grace Hopper",
      "Priya from Northwind",
      "Alan Turing",
    ]);
    expect(draft.wordCount).toBe(18);
    expect(turnsOf(THREE_SPEAKERS)[0]).toEqual({
      name: "Grace Hopper",
      text: "So we agree: no launch before the audit.",
    });
  });

  it("leaves out words still being heard", () => {
    const draft = buildRecordDraft([
      ...THREE_SPEAKERS,
      line({ seq: -1, speaker: GRACE, startMs: 108_000, text: "and one more", final: false }),
    ]);

    expect(draft.segments.map(({ seq }) => seq)).toEqual([4, 5, 6, 7]);
  });

  it("keeps only finals that ended in the last 20 seconds", () => {
    const draft = buildRecordDraft([
      line({ seq: 3, speaker: ALAN, startMs: 60_000, text: "Long before." }),
      ...THREE_SPEAKERS,
    ]);

    expect(draft.segments.map(({ seq }) => seq)).toEqual([4, 5, 6, 7]);
  });

  it("orders by seq and drops duplicates of the same final", () => {
    const draft = buildRecordDraft(
      [...THREE_SPEAKERS].reverse().concat(THREE_SPEAKERS.slice(1, 2)),
    );

    expect(draft.segments.map(({ seq }) => seq)).toEqual([4, 5, 6, 7]);
  });

  it("starts after a missing seq so the server loads exactly the same segments", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS.filter(({ seq }) => seq !== 5));

    expect(draft.segments.map(({ seq }) => seq)).toEqual([6, 7]);
  });

  it("never spans more segments than a call quote allows", () => {
    const burst = Array.from({ length: 70 }, (_, seq) =>
      line({ seq, speaker: seq % 2 === 0 ? GRACE : ALAN, startMs: seq * 250, text: "Yes." }),
    );
    const seqs = buildRecordDraft(burst).segments.map(({ seq }) => seq);

    expect(seqs[0]).toBe(9);
    expect(seqs.at(-1)).toBe(69);
  });

  it("is empty when nothing final has been said", () => {
    const draft = buildRecordDraft([
      line({ seq: -1, speaker: GRACE, startMs: 1000, text: "Hmm", final: false }),
    ]);

    expect(draft).toEqual({ segments: [], turns: [], wordCount: 0 });
    expect(recordQuoteNode({ draft, trim: fullTrim(draft), target: TARGET })).toEqual(
      Option.none(),
    );
  });
});

describe("moveTrim", () => {
  const trim = { start: 2, end: 8 };

  it("never lets the handles cross or leave the words", () => {
    expect(moveTrim({ trim, edge: "start", to: 12, wordCount: 10 })).toEqual({ start: 8, end: 8 });
    expect(moveTrim({ trim, edge: "start", to: -3, wordCount: 10 })).toEqual({ start: 0, end: 8 });
    expect(moveTrim({ trim, edge: "end", to: 1, wordCount: 10 })).toEqual({ start: 2, end: 2 });
    expect(moveTrim({ trim, edge: "end", to: 40, wordCount: 10 })).toEqual({ start: 2, end: 9 });
  });
});

describe("recordQuoteNode", () => {
  it("quotes every turn with the source of the whole window", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);
    const node = recordQuoteNode({ draft, trim: fullTrim(draft), target: TARGET }).pipe(
      Option.getOrThrow,
    );

    expect(isTrimmed(draft, fullTrim(draft))).toBe(false);
    expect(node.attrs?.source).toEqual({
      kind: "call",
      id: "call-1",
      postId: "post-1",
      fromSeq: 4,
      toSeq: 7,
      startMs: 100_000,
      spokenAt: 1_100_000,
    });
    expect(Option.getOrThrow(callQuoteTurns(node))).toEqual(turnsOf(THREE_SPEAKERS));
  });

  it("quotes a 1:1 call, which has no conversation, with a decodable source", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);
    const node = recordQuoteNode({
      draft,
      trim: fullTrim(draft),
      target: { ...TARGET, postId: null },
    }).pipe(Option.getOrThrow);

    expect(node.attrs?.source).toMatchObject({ kind: "call", id: "call-1", postId: null });
    expect(Either.isRight(decodeQuoteAttrs(node.attrs))).toBe(true);
  });

  it("uses the segments actually kept after trimming", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);
    const trim = moveTrim({
      trim: moveTrim({ trim: fullTrim(draft), edge: "start", to: 3, wordCount: draft.wordCount }),
      edge: "end",
      to: 10,
      wordCount: draft.wordCount,
    });
    const node = recordQuoteNode({ draft, trim, target: TARGET }).pipe(Option.getOrThrow);

    expect(isTrimmed(draft, trim)).toBe(true);
    expect(node.attrs?.source).toMatchObject({
      fromSeq: 5,
      toSeq: 6,
      startMs: 101_600,
      spokenAt: 1_101_600,
    });
    expect(Option.getOrThrow(callQuoteTurns(node))).toEqual([
      { name: "Grace Hopper", text: "no launch before the audit." },
      { name: "Priya from Northwind", text: "Northwind can live" },
    ]);
  });

  it("trims inside the first and last words' segments", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);
    const trim = { start: 1, end: 5 };

    expect(keptQuote(draft, trim).turns).toEqual([
      { name: "Grace Hopper", text: "we agree: no launch before" },
    ]);
    expect(recordQuoteNode({ draft, trim, target: TARGET }).pipe(Option.getOrThrow)).toMatchObject({
      attrs: { source: { fromSeq: 4, toSeq: 5, startMs: 100_000 } },
    });
  });

  it("cannot quote before the call's timeline is known", () => {
    const draft = buildRecordDraft(THREE_SPEAKERS);

    expect(
      recordQuoteNode({
        draft,
        trim: fullTrim(draft),
        target: { ...TARGET, timelineOriginMs: null },
      }),
    ).toEqual(Option.none());
  });

  it("wraps the quote in a document for the reply and the chat", () => {
    const node = { type: "quote" };

    expect(quoteDocument(node)).toEqual({ type: "doc", content: [node] });
  });
});
