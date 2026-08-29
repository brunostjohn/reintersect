import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { fitReplies, truncateAtParagraph } from "./budget";

describe("truncateAtParagraph", () => {
  it("leaves text within the budget untouched", () => {
    expect(truncateAtParagraph("short", 10)).toStrictEqual({ text: "short", truncated: false });
  });

  it("cuts at the last paragraph boundary inside the budget", () => {
    expect(truncateAtParagraph("one\n\ntwo\n\nthree", 10)).toStrictEqual({
      text: "one\n\ntwo",
      truncated: true,
    });
  });

  it("hard-cuts when no paragraph boundary fits", () => {
    expect(truncateAtParagraph("abcdefghij", 4)).toStrictEqual({ text: "abcd", truncated: true });
  });
});

describe("fitReplies", () => {
  const measure = (reply: string) => reply.length;

  it("keeps every reply when they all fit", () => {
    const fit = fitReplies({ replies: ["aa", "bb"], budget: 10, measure });

    expect(fit.shown).toStrictEqual(["aa", "bb"]);
    expect(fit.firstOmitted).toStrictEqual(Option.none());
  });

  it("keeps the chronological prefix and names the first reply that did not fit", () => {
    const fit = fitReplies({ replies: ["aa", "bbbbbb", "c"], budget: 5, measure });

    expect(fit.shown).toStrictEqual(["aa"]);
    expect(fit.firstOmitted).toStrictEqual(Option.some("bbbbbb"));
  });

  it("never skips ahead to a smaller later reply", () => {
    const fit = fitReplies({ replies: ["aaaaaa", "b"], budget: 3, measure });

    expect(fit.shown).toStrictEqual([]);
    expect(fit.firstOmitted).toStrictEqual(Option.some("aaaaaa"));
  });
});
