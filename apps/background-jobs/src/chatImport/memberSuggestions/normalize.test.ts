import { describe, expect, it } from "@effect/vitest";
import {
  normalizeEmailLocalPart,
  normalizeIdentity,
} from "#chatImport/memberSuggestions/normalize";

const readable = (raw: string) => normalizeIdentity(raw).readable;

const tokens = (raw: string) => normalizeIdentity(raw).tokens;

describe("normalizeIdentity", () => {
  it.each([
    ["mathematical script", "𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃", "maya ortiz"],
    ["fraktur", "𝔐𝔞𝔶𝔞", "maya"],
    ["double-struck", "𝕄𝕒𝕪𝕒", "maya"],
    ["fullwidth", "ｍａｙａ", "maya"],
    ["circled", "Ⓜⓐⓨⓐ", "maya"],
    ["squared", "🄼🄰🅈🄰", "maya"],
    ["negative squared", "🅼🅰🆈🅰", "maya"],
    ["negative circled", "🅜🅐🅨🅐", "maya"],
    ["regional indicators split by zero-width spaces", "🇲\u200B🇦\u200B🇾\u200B🇦", "maya"],
    ["small caps", "ᴍᴀʏᴀ ᴏʀᴛɪᴢ", "maya ortiz"],
    ["parenthesized letters", "⒨⒜⒴⒜", "maya"],
    ["zalgo", "M̸̡͝a̷̧͝y̵̢͠a̶̡͝", "maya"],
    ["accents", "Zoë Müller", "zoe muller"],
    ["emoji", "🌸maya🌸", "maya"],
    ["emoji joined with a zero-width joiner", "👩\u200D💻 Maya", "maya"],
    ["country flag", "Maya 🇲🇽", "maya"],
    ["stream tag", "[TTV] maya", "maya"],
    ["corner bracket role tag", "「MOD」Maya", "maya"],
    ["status suffix", "maya | AFK", "maya"],
    ["pronouns", "maya ✦ she/her", "maya"],
    ["bullet separator", "Maya • Ortiz", "maya ortiz"],
    ["xX wrapper", "xX_maya_Xx", "maya"],
    ["xX wrapper around camel case", "xXMayaOrtizXx", "maya ortiz"],
    ["Cyrillic homoglyphs", "Mаya Оrtiz", "maya ortiz"],
    ["Greek and Cyrillic homoglyphs", "Ηannah Ѕchmidt", "hannah schmidt"],
    ["zero-width characters", "Ma\u200Dya Or\u200Ctiz\u2060", "maya ortiz"],
    ["right-to-left override", "\u202Ezitro ayam", "maya ortiz"],
    ["left-to-right marks", "\u200EMaya\u200F", "maya"],
    ["Hangul filler name", "\u3164", ""],
    ["legacy discriminator", "maya#0420", "maya"],
    ["camel case", "MayaOrtiz", "maya ortiz"],
    ["alternating case", "mAyA oRtIz", "maya ortiz"],
    ["snake case with year", "maya_ortiz_1993", "maya ortiz"],
    ["dots", "maya.ortiz", "maya ortiz"],
    ["spaced letters", "M A Y A", "maya"],
    ["spaced fullwidth letters", "ｍ ａ ｙ ａ", "maya"],
    ["apostrophe", "O'Connor", "oconnor"],
    ["decorated brackets", "꧁༺ 𝓜𝓪𝔂𝓪 ༻꧂", "maya"],
  ])("folds %s", (_label, raw, expected) => {
    expect(readable(raw)).toBe(expected);
  });

  it("decodes leetspeak and keeps both readings of a one", () => {
    expect(readable("m4y4_0rt1z")).toBe("maya ortiz");
    expect(tokens("n1ck")).toEqual(expect.arrayContaining(["nick", "nlck"]));
    expect(readable("$t3v3")).toBe("steve");
    expect(readable("T0ny Ru$$o")).toBe("tony russo");
  });

  it("drops trailing years and pure numbers but keeps a single leet digit", () => {
    expect(readable("mo_1993")).toBe("mo");
    expect(readable("maya2003")).toBe("maya");
    expect(tokens("maya7")).toEqual(expect.arrayContaining(["mayat", "maya"]));
  });

  it("transliterates Cyrillic names with common romanizations", () => {
    expect(tokens("Дмитрий Волков")).toEqual(
      expect.arrayContaining(["dmitrii", "dmitri", "dmitry", "dmitriy", "volkov"]),
    );
    expect(tokens("Александр")).toEqual(expect.arrayContaining(["aleksandr", "alexandr"]));
  });

  it("reads an all-Cyrillic look-alike both ways", () => {
    expect(tokens("Мауа")).toEqual(expect.arrayContaining(["maua", "maya"]));
  });

  it("transliterates Greek names", () => {
    expect(readable("Γιώργος Παπαδόπουλος")).toBe("giorgos papadopoulos");
    expect(tokens("Γιώργος")).toEqual(expect.arrayContaining(["yorgos"]));
    expect(readable("Νίκος")).toBe("nikos");
  });

  it("leaves CJK names unromanized", () => {
    expect(readable("田中優")).toBe("田中優");
  });

  it("keeps the original and a fused form", () => {
    const identity = normalizeIdentity("[TTV] 𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃");

    expect(identity.original).toBe("[TTV] 𝓜𝓪𝔂𝓪 𝓞𝓻𝓽𝓲𝔃");
    expect(identity.fused).toBe("mayaortiz");
  });

  it("strips plus addressing from email local parts", () => {
    expect(normalizeEmailLocalPart("maya.ortiz+discord").fused).toBe("mayaortiz");
  });
});
