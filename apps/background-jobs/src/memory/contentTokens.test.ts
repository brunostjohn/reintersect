import { describe, expect, it } from "@effect/vitest";
import { HashSet } from "effect";
import { CONTENT_STOPWORDS, contentTokens, wordTokens } from "#memory/contentTokens";

describe("contentTokens", () => {
  it("drops stopwords and short tokens, then folds plurals", () => {
    expect(contentTokens("Why are the queues stalling on our Redis workers?")).toEqual([
      "queue",
      "stalling",
      "redi",
      "worker",
    ]);
  });

  it("checks stopwords before folding the plural", () => {
    expect(contentTokens("does this thing")).toEqual(["thing"]);
  });

  it("keeps letters and digits from any script", () => {
    expect(contentTokens("Café 2026 budget, naïve plan")).toEqual([
      "café",
      "2026",
      "budget",
      "naïve",
      "plan",
    ]);
  });

  it("returns nothing for text made only of stopwords", () => {
    expect(contentTokens("what about the one that was done")).toEqual([]);
  });
});

describe("wordTokens", () => {
  it("keeps stopwords but still drops short tokens and folds plurals", () => {
    expect(wordTokens("Does the queue stall?")).toEqual(["doe", "the", "queue", "stall"]);
  });
});

describe("CONTENT_STOPWORDS", () => {
  it("holds the reply hint stopwords", () => {
    expect(HashSet.has(CONTENT_STOPWORDS, "should")).toBe(true);
    expect(HashSet.size(CONTENT_STOPWORDS)).toBe(79);
  });
});
