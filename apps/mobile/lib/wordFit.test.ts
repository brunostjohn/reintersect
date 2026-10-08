/// <reference types="jest" />

import type { FitPhase } from "./wordFit";
import { advanceFit, keepHyphenatedWords, MEASURE } from "./wordFit";

const grownHeads = (text: string, phase: FitPhase): string[] =>
  phase.kind === "verify"
    ? [
        text.slice(0, phase.cut),
        ...grownHeads(
          text,
          advanceFit({ phase, lines: [text], text, numberOfLines: 1, cutting: true }),
        ),
      ]
    : [];

const heads = (text: string) =>
  grownHeads(
    text,
    advanceFit({ phase: MEASURE, lines: ["", text], text, numberOfLines: 1, cutting: true }),
  );

describe("word cuts", () => {
  it("cuts after every word except the last", () => {
    expect(heads("Review v9 Echo reply")).toEqual(["Review", "Review v9", "Review v9 Echo"]);
  });

  it("strips separators and punctuation left before the ellipsis", () => {
    expect(heads("Live now · 1 in it · Acme partners")).toEqual([
      "Live",
      "Live now",
      "Live now · 1",
      "Live now · 1 in",
      "Live now · 1 in it",
      "Live now · 1 in it · Acme",
    ]);
    expect(heads("keeps working, for one more.")).toEqual([
      "keeps",
      "keeps working",
      "keeps working, for",
      "keeps working, for one",
    ]);
  });

  it("keeps hyphenated words whole", () => {
    expect(heads("becomes read-only today")).toEqual(["becomes", "becomes read-only"]);
  });

  it("has nothing to cut in a single word", () => {
    expect(heads("Supercalifragilistic")).toEqual([]);
  });
});

describe("advanceFit", () => {
  const text = "Review v9 panel subagent";
  const advance = (phase: FitPhase, lines: readonly string[], cutting = true) =>
    advanceFit({ phase, lines, text, numberOfLines: 1, cutting });

  it("settles on the full text when it fits", () => {
    expect(advance(MEASURE, [text])).toEqual({ kind: "fits" });
  });

  it("starts verifying at the last whole word of the allowed lines", () => {
    expect(advance(MEASURE, ["Review v9 ", "panel subagent"])).toEqual({ kind: "verify", cut: 9 });
    expect(advance(MEASURE, ["Review v9 panel su", "bagent"])).toEqual({
      kind: "verify",
      cut: 15,
    });
  });

  it("grows while the cut fits and keeps the last one that did", () => {
    const grown = advance({ kind: "verify", cut: 9 }, ["Review v9…"]);
    expect(grown).toEqual({ kind: "verify", cut: 15, best: 9, ceiling: undefined });
    expect(advance(grown, ["Review v9 panel…"])).toEqual({ kind: "cut", cut: 15 });
    expect(advance(grown, ["Review v9 ", "panel…"])).toEqual({ kind: "cut", cut: 9 });
  });

  it("shrinks below a cut that overflows without growing past it again", () => {
    const shrunk = advance({ kind: "verify", cut: 15 }, ["Review v9 ", "panel…"]);
    expect(shrunk).toEqual({ kind: "verify", cut: 9, ceiling: 15 });
    expect(advance(shrunk, ["Review v9…"])).toEqual({ kind: "cut", cut: 9 });
  });

  it("overflows without cutting when a fallback replaces the text", () => {
    expect(advance(MEASURE, ["Review v9 ", "panel subagent"], false)).toEqual({
      kind: "overflow",
    });
  });

  it("overflows when no word fits", () => {
    expect(advance({ kind: "verify", cut: 6 }, ["Revi", "ew…"])).toEqual({ kind: "overflow" });
    expect(
      advanceFit({
        phase: MEASURE,
        lines: ["Supercalifrag", "ilistic"],
        text: "Supercalifragilistic",
        numberOfLines: 1,
        cutting: true,
      }),
    ).toEqual({ kind: "overflow" });
  });

  it("leaves settled phases alone", () => {
    expect(advance({ kind: "cut", cut: 9 }, ["a", "b"])).toEqual({ kind: "cut", cut: 9 });
  });
});

describe("keepHyphenatedWords", () => {
  it("swaps hyphens inside words for non-breaking hyphens", () => {
    expect(keepHyphenatedWords("#ext-review-v9 becomes read-only - for now")).toBe(
      "#ext\u2011review\u2011v9 becomes read\u2011only - for now",
    );
  });
});
