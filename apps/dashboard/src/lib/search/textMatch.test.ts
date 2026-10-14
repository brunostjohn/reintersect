import { describe, expect, it } from "vitest";
import {
  MATCH_EXACT,
  MATCH_NONE,
  MATCH_PREFIX,
  MATCH_WORD_PREFIX,
  matchQuality,
  normalize,
} from "./textMatch";

describe("normalize", () => {
  it("strips diacritics, lowercases and collapses whitespace", () => {
    expect(normalize("  Crème   Brûlée\t\nÉTÉ ")).toBe("creme brulee ete");
  });

  it("folds precomposed and decomposed forms together", () => {
    expect(normalize("café")).toBe(normalize("café"));
  });

  it("keeps non-Latin scripts", () => {
    expect(normalize("Привет Мир")).toBe("привет мир");
  });
});

describe("matchQuality", () => {
  it("scores an exact match after normalization highest", () => {
    expect(matchQuality("Zoë Smith", "zoe  smith")).toBe(MATCH_EXACT);
  });

  it("scores a title prefix below exact", () => {
    expect(matchQuality("Design team", "des")).toBe(MATCH_PREFIX);
    expect(matchQuality("Design team", "design t")).toBe(MATCH_PREFIX);
  });

  it("scores a word prefix below a title prefix", () => {
    expect(matchQuality("Design team", "tea")).toBe(MATCH_WORD_PREFIX);
    expect(matchQuality("Design team", "xyz tea")).toBe(MATCH_WORD_PREFIX);
  });

  it("splits words on punctuation for word prefixes", () => {
    expect(matchQuality("Jean-Luc Picard", "luc")).toBe(MATCH_WORD_PREFIX);
    expect(matchQuality("Mary O'Neil", "neil")).toBe(MATCH_WORD_PREFIX);
    expect(matchQuality("Q4 (Powers) review", "powers")).toBe(MATCH_WORD_PREFIX);
    expect(matchQuality("Mary O'Neil", "o'ne")).toBe(MATCH_WORD_PREFIX);
    expect(matchQuality("Captain Jean-Luc Picard", "jean-luc")).toBe(MATCH_WORD_PREFIX);
  });

  it("scores no match as none", () => {
    expect(matchQuality("Design team", "eam")).toBe(MATCH_NONE);
  });

  it("scores an empty query or text as none", () => {
    expect(matchQuality("Design team", "")).toBe(MATCH_NONE);
    expect(matchQuality("Design team", "   ")).toBe(MATCH_NONE);
    expect(matchQuality("", "design")).toBe(MATCH_NONE);
  });
});
