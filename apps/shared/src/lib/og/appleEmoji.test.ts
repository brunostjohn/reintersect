import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { writeSfnt } from "$lib/server/fonts/appleEmojiFont";
import { appleEmojiTestFont, fakePng } from "$lib/server/fonts/appleEmojiFontFixture";
import { appleEmojiGlyphNames, openAppleEmojiFont } from "./appleEmoji";

const NAMES = [
  "u1F680",
  "u2764",
  "u1F469_u1F4BB.3",
  "u0031_u20E3",
  "u1F1EE_u1F1EA",
  "u1F44D.0",
  "u1F3FB",
  "u1F9D1_u1F91D_u1F9D1.51",
];

describe("appleEmojiGlyphNames", () => {
  it.each([
    { emoji: "🚀", names: ["u1F680", "u1F680.0"] },
    { emoji: "❤️", names: ["u2764", "u2764.0"] },
    { emoji: "👩🏽‍💻", names: ["u1F469_u1F4BB.3", "u1F469_u1F3FD_u1F4BB"] },
    { emoji: "1️⃣", names: ["u0031_u20E3", "u0031_u20E3.0"] },
    { emoji: "🇮🇪", names: ["u1F1EE_u1F1EA", "u1F1EE_u1F1EA.0"] },
    { emoji: "🏻", names: ["u1F3FB"] },
    {
      emoji: "🧑🏿‍🤝‍🧑🏻",
      names: ["u1F9D1_u1F91D_u1F9D1.51", "u1F9D1_u1F3FF_u1F91D_u1F9D1_u1F3FB"],
    },
  ])("names $emoji the way Apple Color Emoji does", ({ emoji, names }) => {
    expect(appleEmojiGlyphNames(emoji)).toEqual(names);
  });
});

describe("openAppleEmojiFont", () => {
  const font = openAppleEmojiFont(appleEmojiTestFont({ names: NAMES, ppems: [32, 64, 96] }));
  const glyphOf = (name: string) => NAMES.indexOf(name) + 1;

  it("uses the smallest strike that stays crisp at the card's largest emoji", () => {
    expect(font.ppem).toBe(64);
  });

  it.each([
    { emoji: "🚀", name: "u1F680" },
    { emoji: "❤️", name: "u2764" },
    { emoji: "👩🏽‍💻", name: "u1F469_u1F4BB.3" },
    { emoji: "1️⃣", name: "u0031_u20E3" },
    { emoji: "🇮🇪", name: "u1F1EE_u1F1EA" },
    { emoji: "👍", name: "u1F44D.0" },
    { emoji: "🏻", name: "u1F3FB" },
    { emoji: "🧑🏿‍🤝‍🧑🏻", name: "u1F9D1_u1F91D_u1F9D1.51" },
  ])("finds the glyph for $emoji", ({ emoji, name }) => {
    expect(Option.getOrNull(font.image(emoji))).toEqual(fakePng(glyphOf(name), 64));
  });

  it("has nothing for a grapheme the font doesn't draw", () => {
    expect(font.image("😀")).toEqual(Option.none());
    expect(font.image("a")).toEqual(Option.none());
  });

  it("fails loudly with the missing table named", () => {
    const withoutPost = writeSfnt(new Map([["CBLC", Uint8Array.of(0)]]));

    expect(() => openAppleEmojiFont(new Uint8Array(12))).toThrow(/no post table/u);
    expect(() => openAppleEmojiFont(withoutPost)).toThrow(
      expect.objectContaining({ _tag: "AppleEmojiFontError", table: "post", problem: "missing" }),
    );
  });
});
