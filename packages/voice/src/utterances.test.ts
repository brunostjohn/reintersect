import type { QuotableSegment } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { QUOTE_MAX_WORDS } from "#constants";
import { FILLER_PATTERN, fillerRatio, pickQuotes } from "./utterances.ts";

const CLEAN_WORDS = ["ship", "the", "deck", "to", "acme", "before", "launch", "day"];

const clean = (count: number) =>
  Array.from({ length: count }, (_, index) => CLEAN_WORDS[index % CLEAN_WORDS.length]).join(" ");

const FILLER_HEAVY = Array.from({ length: 10 }, () => "um so ship it").join(" ");

const segment = (seq: number, text: string): QuotableSegment => ({
  seq,
  startMs: seq * 40_000,
  endMs: seq * 40_000 + 10_000,
  text,
});

const seqs = (segments: ReadonlyArray<QuotableSegment>) => segments.map(({ seq }) => seq);

describe("fillerRatio", () => {
  it("is zero for speech without fillers", () => {
    expect(fillerRatio("We ship the deck on Friday.")).toBe(0);
  });

  it("divides filler tokens by word tokens", () => {
    expect(fillerRatio("um so I think we should like ship it")).toBeCloseTo(3 / 9);
  });

  it("counts a multi word filler as one filler token", () => {
    expect(fillerRatio("you know it works")).toBeCloseTo(1 / 4);
    expect(fillerRatio("I mean sort of")).toBeCloseTo(2 / 4);
  });

  it("ignores case and punctuation and matches drawn out fillers", () => {
    expect(fillerRatio("UM, Okay.")).toBe(1);
    expect(fillerRatio("ummm hmmm uhh")).toBe(1);
  });

  it("counts okay once rather than as ok", () => {
    expect(fillerRatio("okay")).toBe(1);
  });

  it("matches whole words only", () => {
    expect(fillerRatio("sofa justice likely wellness")).toBe(0);
  });

  it("is zero for empty text", () => {
    expect(fillerRatio("")).toBe(0);
  });

  it("gives the same answer on repeated calls with the shared global pattern", () => {
    const text = "so yeah we should just ship it";

    expect(fillerRatio(text)).toBe(fillerRatio(text));
    expect(FILLER_PATTERN.lastIndex).toBe(0);
  });
});

describe("pickQuotes", () => {
  it("picks the three best scoring segments and returns them in time order", () => {
    const picked = pickQuotes({
      segments: [
        segment(0, clean(10)),
        segment(1, clean(40)),
        segment(2, clean(20)),
        segment(3, clean(30)),
      ],
    });

    expect(seqs(picked)).toEqual([1, 2, 3]);
  });

  it("skips short, filler heavy and unbroken over-long segments while enough others qualify", () => {
    const picked = pickQuotes({
      segments: [
        segment(0, clean(5)),
        segment(1, clean(12)),
        segment(2, FILLER_HEAVY),
        segment(3, clean(14)),
        segment(4, clean(QUOTE_MAX_WORDS + 10)),
        segment(5, clean(16)),
      ],
    });

    expect(seqs(picked)).toEqual([1, 3, 5]);
  });

  it("keeps the minimum gap between picked starts", () => {
    const picked = pickQuotes({
      segments: [
        { ...segment(0, clean(40)), startMs: 0 },
        { ...segment(1, clean(30)), startMs: 10_000 },
        { ...segment(2, clean(20)), startMs: 50_000 },
      ],
      count: 2,
    });

    expect(seqs(picked)).toEqual([0, 2]);
  });

  it("fills with the longest remaining segments when too few qualify", () => {
    const segments = [segment(0, clean(20)), segment(1, clean(5)), segment(2, FILLER_HEAVY)];

    expect(seqs(pickQuotes({ segments, count: 2 }))).toEqual([0, 2]);
    expect(seqs(pickQuotes({ segments }))).toEqual([0, 1, 2]);
  });

  it("leaves out fragments as fillers, keeping one only when the voice said nothing longer", () => {
    const fragments = [
      { ...segment(0, "Yeah. Mhmm."), startMs: 55_000 },
      { ...segment(1, "I"), startMs: 56_000 },
      { ...segment(2, "was"), startMs: 56_400 },
    ];

    expect(seqs(pickQuotes({ segments: fragments }))).toEqual([0]);
    expect(seqs(pickQuotes({ segments: [...fragments, segment(3, clean(5))] }))).toEqual([3]);
  });

  it("gives up the gap only when no spaced segment is left", () => {
    const picked = pickQuotes({
      segments: [
        { ...segment(0, clean(40)), startMs: 0 },
        { ...segment(1, clean(30)), startMs: 10_000 },
      ],
      count: 2,
    });

    expect(seqs(picked)).toEqual([0, 1]);
  });

  it("honours a custom gap", () => {
    const picked = pickQuotes({
      segments: [
        { ...segment(0, clean(40)), startMs: 0 },
        { ...segment(1, clean(30)), startMs: 10_000 },
        { ...segment(2, clean(20)), startMs: 50_000 },
      ],
      count: 2,
      minGapMs: 5000,
    });

    expect(seqs(picked)).toEqual([0, 1]);
  });

  it("trims a long segment at its last sentence end within the word limit", () => {
    const kept = `${clean(9)} one. ${clean(39)} two.`;
    const original = segment(0, `${kept} ${clean(20)}`);

    expect(pickQuotes({ segments: [original] })).toEqual([{ ...original, text: kept }]);
  });

  it("uses an unbroken over-long segment only as a fallback, cut at the word limit", () => {
    const unbroken = segment(0, clean(QUOTE_MAX_WORDS + 10));

    expect(pickQuotes({ segments: [unbroken, segment(1, clean(10))], count: 1 })).toEqual([
      segment(1, clean(10)),
    ]);

    expect(pickQuotes({ segments: [unbroken], count: 1 })).toEqual([
      { ...unbroken, text: clean(QUOTE_MAX_WORDS) },
    ]);
  });

  it("returns nothing for no segments or segments without words", () => {
    expect(pickQuotes({ segments: [] })).toEqual([]);
    expect(pickQuotes({ segments: [segment(0, "   ")] })).toEqual([]);
  });
});
