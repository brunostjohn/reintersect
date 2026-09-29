import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { VOICE_RULES_SECTION } from "#voice/prompt";
import { AI_WORDS } from "#voice/rules";

describe("VOICE_RULES_SECTION", () => {
  it("names every stock AI word", () => {
    expect(Array.every(AI_WORDS, (word) => VOICE_RULES_SECTION.includes(word))).toBe(true);
  });

  it("covers dashes, contrasts, staged colons, stock phrases, bold labels and sentence case", () => {
    expect(VOICE_RULES_SECTION).toContain("em dash");
    expect(VOICE_RULES_SECTION).toContain('"not X but Y"');
    expect(VOICE_RULES_SECTION).toContain("Here's the thing:");
    expect(VOICE_RULES_SECTION).toContain("I hope this helps");
    expect(VOICE_RULES_SECTION).toContain("**Summary:**");
    expect(VOICE_RULES_SECTION).toContain("sentence case");
  });

  it("is a single paragraph that never uses a dash itself", () => {
    expect(VOICE_RULES_SECTION).not.toContain("\n");
    expect(/[\u2013\u2014]|\s-{1,2}\s/.test(VOICE_RULES_SECTION)).toBe(false);
  });
});
