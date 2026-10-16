import { describe, expect, it } from "vitest";
import { badgeChipGlyph, TONE_ROLES, toneSpoken } from "./tones.ts";

describe("TONE_ROLES", () => {
  it("pairs every non-neutral role with a glyph, a spoken word and its own ink", () => {
    expect(TONE_ROLES.neutral).toMatchObject({ glyph: undefined, word: undefined });
    expect(TONE_ROLES.info).toMatchObject({ glyph: "info", ink: "toneInfoInk", fill: "info" });
    expect(TONE_ROLES.success).toMatchObject({ glyph: "circle-check", ink: "toneSuccessInk" });
    expect(TONE_ROLES.warning).toMatchObject({ glyph: "triangle-alert", ink: "toneWarningInk" });
    expect(TONE_ROLES.danger).toMatchObject({ glyph: "octagon-alert", fill: "destructive" });
    expect(TONE_ROLES.danger.word()).toBe("Important");
  });
});

describe("toneSpoken", () => {
  it("adds the tone word to toned labels only", () => {
    expect(toneSpoken({ label: "SEV1", role: "danger" })).toBe("SEV1, Important");
    expect(toneSpoken({ label: "Draft", role: "neutral" })).toBe("Draft");
  });
});

describe("badgeChipGlyph", () => {
  it("draws a swatch, then a tone glyph, then a neutral badge's icon", () => {
    expect(badgeChipGlyph({ label: "bug", swatch: "#d73a4a" })).toStrictEqual({
      kind: "swatch",
      color: "#d73a4a",
    });
    expect(badgeChipGlyph({ label: "Failing", tone: "danger" })).toStrictEqual({
      kind: "tone",
      glyph: "octagon-alert",
    });
    expect(badgeChipGlyph({ label: "Docs", tone: "neutral", icon: "book" })).toStrictEqual({
      kind: "icon",
      name: "book",
    });
    expect(badgeChipGlyph({ label: "Plain" })).toStrictEqual({ kind: "none" });
  });
});
