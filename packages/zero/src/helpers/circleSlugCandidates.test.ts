import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  CircleSlugSuffixesSchema,
  circleSlugCandidates,
  createCircleSlugSuffixes,
} from "./circleSlugCandidates";

describe("circle slug candidates", () => {
  it("generates independent suffixes beginning at two characters", () => {
    const suffixes = createCircleSlugSuffixes();

    expect(suffixes.map((suffix) => suffix.length)).toEqual([2, 4, 6, 12]);
    expect(Schema.is(CircleSlugSuffixesSchema)(suffixes)).toBe(true);
    expect(circleSlugCandidates({ slug: "design", suffixes: ["k7", "m2p9"] })).toEqual([
      "design",
      "design-k7",
      "design-m2p9",
    ]);
  });

  it.each([[], ["a"], ["A2"], ["a-"], ["abcdefghijklmn"], Array.from({ length: 13 }, () => "ab")])(
    "rejects malformed or unbounded suffix lists: %j",
    (...suffixes) => {
      expect(Schema.is(CircleSlugSuffixesSchema)(suffixes)).toBe(false);
    },
  );
});
