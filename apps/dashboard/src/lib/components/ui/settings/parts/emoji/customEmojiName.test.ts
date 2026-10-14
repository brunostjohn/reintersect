import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  slugifyEmojiName,
  validateCustomEmojiAlias,
  validateCustomEmojiName,
} from "./customEmojiName";

const RESERVED = new Set(["smile", "thumbsup"]);

const validate = (name: string, taken: ReadonlySet<string> = new Set()) =>
  validateCustomEmojiName({
    name,
    isReserved: (candidate) => RESERVED.has(candidate),
    isTaken: (candidate) => taken.has(candidate),
  });

describe("slugifyEmojiName", () => {
  it.each([
    ["gooseProfile.png", "gooseprofile"],
    ["Party Parrot.gif", "party-parrot"],
    ["ship_it!!.webp", "ship_it"],
    ["--hello--.png", "hello"],
    ["Café Crème.jpeg", "cafe-creme"],
    ["日本語 goose.png", "goose"],
    ["no-extension", "no-extension"],
    [".hidden", "hidden"],
    ["archive.tar.gz", "archive.tar"],
    ["c++.png", "c++"],
    ["ship.it.png", "ship.it"],
  ])("turns %s into %s", (fileName, expected) => {
    expect(slugifyEmojiName(fileName)).toBe(expected);
  });

  it("cuts long names to 32 characters without a trailing separator", () => {
    const slug = slugifyEmojiName(`${"a".repeat(31)} b and more words.png`);

    expect(slug).toBe("a".repeat(31));
    expect(slugifyEmojiName(`${"x".repeat(40)}.png`)).toHaveLength(32);
  });

  it("returns an empty name when nothing usable is left", () => {
    expect(slugifyEmojiName("🎉🎉.png")).toBe("");
  });
});

describe("validateCustomEmojiName", () => {
  it("accepts a valid name after trimming and lowercasing", () => {
    expect(validate("  Ship_It-2 ")).toStrictEqual(Option.none());
  });

  it.each(["dots.too", "c++"])('accepts "%s"', (name) => {
    expect(validate(name)).toStrictEqual(Option.none());
  });

  it.each(["a", "has space", "x".repeat(33), "", "émoji"])(
    'flags "%s" as a format issue',
    (name) => {
      expect(validate(name)).toStrictEqual(Option.some("format"));
    },
  );

  it("flags standard shortcodes", () => {
    expect(validate("Smile")).toStrictEqual(Option.some("reserved"));
  });

  it("flags names already in use", () => {
    expect(validate("goose", new Set(["goose"]))).toStrictEqual(Option.some("taken"));
  });

  it("checks the normalized name against the taken names", () => {
    expect(validate("  GOOSE ", new Set(["goose"]))).toStrictEqual(Option.some("taken"));
  });
});

describe("validateCustomEmojiAlias", () => {
  const validateAlias = (name: string, aliasCount: number) =>
    validateCustomEmojiAlias({
      name,
      isReserved: (candidate) => RESERVED.has(candidate),
      isTaken: (candidate) => candidate === "goose",
      aliasCount,
    });

  it("accepts a free name below the limit", () => {
    expect(validateAlias("honk", 19)).toStrictEqual(Option.none());
  });

  it("flags the alias limit before any name issue", () => {
    expect(validateAlias("goose", 20)).toStrictEqual(Option.some("limit"));
  });

  it("falls through to name issues below the limit", () => {
    expect(validateAlias("goose", 0)).toStrictEqual(Option.some("taken"));
    expect(validateAlias("Smile", 0)).toStrictEqual(Option.some("reserved"));
  });
});
