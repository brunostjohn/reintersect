import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { reactionNamesSummary, reactionRemainder } from "./viewerReactions";

const reaction = (count: number, names: ReadonlyArray<string>) => ({
  emoji: "👍",
  count,
  names: [...names],
});

describe("reactionRemainder", () => {
  it("counts the people the capped name list leaves out", () => {
    expect(
      reactionRemainder(
        reaction(
          24,
          Array.from({ length: 20 }, (_, i) => `P${i}`),
        ),
      ),
    ).toBe(4);
    expect(reactionRemainder(reaction(2, ["Mara Quinn", "Dev Patel"]))).toBe(0);
  });
});

describe("reactionNamesSummary", () => {
  it("names one, two, or two and the rest", () => {
    expect(reactionNamesSummary(reaction(1, ["Mara Quinn"]))).toBe("Mara Quinn");
    expect(reactionNamesSummary(reaction(2, ["Mara Quinn", "Aaron Boodman · Rocicorp"]))).toBe(
      m.text_reactions_summary_pair({ first: "Mara Quinn", second: "Aaron Boodman · Rocicorp" }),
    );
    expect(reactionNamesSummary(reaction(5, ["Mara Quinn", "Dev Patel", "Lena Ortiz"]))).toBe(
      m.text_reactions_summary_more({ first: "Mara Quinn", second: "Dev Patel", count: 3 }),
    );
  });

  it("falls back to the unknown reactor without names", () => {
    expect(reactionNamesSummary(reaction(1, []))).toBe(m.text_reactions_unknown_reactor());
  });
});
