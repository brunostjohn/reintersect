import { describe, expect, it } from "vitest";
import {
  isNearlySameRange,
  rangeOverlapRatio,
  snapToWordBoundaries,
} from "#isomorphic/anchor/index.ts";

const rangeOf = (text: string, exact: string) => {
  const start = text.indexOf(exact);

  if (start < 0) throw new Error(`fixture text does not contain ${exact}`);
  return { start, end: start + exact.length };
};

const snapped = (text: string, exact: string) => {
  const { start, end } = snapToWordBoundaries({ text, ...rangeOf(text, exact) });

  return text.slice(start, end);
};

describe("snapToWordBoundaries", () => {
  const text = "We ship the onboarding checklist on Friday, then polish.";

  it("extends a start that sits inside a word", () => {
    expect(snapped(text, "boarding checklist")).toBe("onboarding checklist");
  });

  it("extends an end that sits inside a word", () => {
    expect(snapped(text, "onboarding check")).toBe("onboarding checklist");
  });

  it("extends both edges", () => {
    expect(snapped(text, "hip the onboard")).toBe("ship the onboarding");
  });

  it("trims whitespace at both edges", () => {
    expect(snapped(text, " the onboarding ")).toBe("the onboarding");
    expect(snapped("First line\n\nSecond line\n", "line\n\n")).toBe("line");
  });

  it("keeps punctuation that was selected and does not add punctuation that was not", () => {
    expect(snapped(text, "on Friday,")).toBe("on Friday,");
    expect(snapped(text, "n Frid")).toBe("on Friday");
    expect(snapped(text, ", then")).toBe(", then");
  });

  it("treats apostrophes between letters as part of the word", () => {
    expect(snapped("We don't know O'Neil yet", "n't kn")).toBe("don't know");
    expect(snapped("We don't know O'Neil yet", "Neil")).toBe("O'Neil");
    expect(snapped("Ask Priya’s team", "ya’s")).toBe("Priya’s");
    expect(snapped("the 'quoted' word", "quot")).toBe("quoted");
  });

  it("treats accented letters and numbers as word characters", () => {
    expect(snapped("Le café crème arrive", "fé crè")).toBe("café crème");
    expect(snapped("Version 2048 ships", "04")).toBe("2048");
    expect(snapped("snake_case names", "ke_ca")).toBe("snake_case");
  });

  it("snaps scripts without spaces to dictionary words", () => {
    const sentence = "我们明天发布新版本，然后庆祝。";

    expect(snapped(sentence, "明天")).toBe("明天");
    expect(snapped(sentence, "天发")).toBe("明天发布");
  });

  it("leaves a range already on word boundaries unchanged", () => {
    expect(snapToWordBoundaries({ text, ...rangeOf(text, "the onboarding") })).toEqual(
      rangeOf(text, "the onboarding"),
    );
  });

  it("collapses an empty or whitespace-only selection", () => {
    expect(snapToWordBoundaries({ text: "a   b", start: 1, end: 4 })).toEqual({ start: 4, end: 4 });
    expect(snapToWordBoundaries({ text: "a b", start: 2, end: 2 })).toEqual({ start: 2, end: 2 });
  });
});

describe("isNearlySameRange", () => {
  const text = "We agreed to ship the new onboarding checklist on Friday, with polish first.";
  const passage = rangeOf(text, "ship the new onboarding checklist on Friday");

  it("accepts a range one character off at an edge", () => {
    const left = rangeOf(text, "ship the new onboarding checklist on Friday,");

    expect(isNearlySameRange({ text, left, right: passage })).toBe(true);
  });

  it("accepts a range one word off at one edge", () => {
    const left = rangeOf(text, "the new onboarding checklist on Friday");

    expect(isNearlySameRange({ text, left, right: passage })).toBe(true);
  });

  it("rejects a single word inside the sentence", () => {
    const left = rangeOf(text, "onboarding");

    expect(isNearlySameRange({ text, left, right: passage })).toBe(false);
  });

  it("rejects a sentence around a single word", () => {
    const right = rangeOf(text, "onboarding");

    expect(isNearlySameRange({ text, left: passage, right })).toBe(false);
  });

  it("rejects adjacent ranges that do not overlap", () => {
    expect(
      isNearlySameRange({ text, left: rangeOf(text, "ship"), right: rangeOf(text, "the") }),
    ).toBe(false);
  });

  it("accepts ranges that overlap by at least 80 percent", () => {
    const words = "one two three four five six seven eight nine ten";
    const whole = { start: 0, end: 50 };

    expect(isNearlySameRange({ text: words, left: whole, right: { start: 0, end: 40 } })).toBe(
      true,
    );
    expect(isNearlySameRange({ text: words, left: whole, right: { start: 0, end: 39 } })).toBe(
      false,
    );
  });
});

describe("rangeOverlapRatio", () => {
  it("divides the overlap by the union", () => {
    expect(rangeOverlapRatio({ start: 0, end: 10 }, { start: 5, end: 15 })).toBeCloseTo(1 / 3);
    expect(rangeOverlapRatio({ start: 0, end: 5 }, { start: 5, end: 10 })).toBe(0);
  });
});
