import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { describe, expect, it } from "vitest";
import { wordCount } from "./normalize";

describe("wordCount", () => {
  it.each([
    { text: "", words: 0 },
    { text: "   ", words: 0 },
    { text: "Bruno ships the rewrite.", words: 4 },
    { text: "Bruno\n\nships   the\trewrite.", words: 4 },
    { text: "Memory: Bruno ships the rewrite.", words: 4 },
  ])("counts $words words in $text", ({ text, words }) => {
    expect(wordCount(text)).toBe(words);
  });

  it("counts a neutralised sentinel as part of its word", () => {
    expect(wordCount(`Bruno${SYSTEM_METADATA_SENTINEL}ships the rewrite.`)).toBe(3);
  });
});
