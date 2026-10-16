import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  graphemeLength,
  hasVisibleText,
  normalizedLabel,
  VisibleLabelSchema,
  visibleText,
} from "./text.ts";

const FAMILY = "\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}";
const FLAG = "\u{1F1EE}\u{1F1EA}";
const E_ACUTE = "é";
const ZALGO = `Z${"̶͓̰̕".repeat(12)}`;

describe("graphemeLength", () => {
  it.each([
    ["plain text", "Deploy", 6],
    ["an emoji ZWJ family", FAMILY, 1],
    ["a flag", FLAG, 1],
    ["a combining accent", E_ACUTE, 1],
    ["Zalgo on one base", ZALGO, 1],
    ["mixed text", `Ship ${FAMILY}!`, 7],
    ["an empty string", "", 0],
  ])("counts %s", (_, text, length) => {
    expect(graphemeLength(text)).toBe(length);
  });
});

describe("hasVisibleText", () => {
  it.each([
    ["a zero-width space", "​"],
    ["a Hangul filler", "ㅤ"],
    ["the Hangul choseong and jungseong fillers", "ᅟᅠ"],
    ["a halfwidth Hangul filler", "ﾠ"],
    ["a braille blank", "⠀"],
    ["whitespace and joiners", " \t‍⁠ "],
    ["combining marks alone", "̶́"],
    ["an empty string", ""],
  ])("rejects %s", (_, text) => {
    expect(hasVisibleText(text)).toBe(false);
  });

  it.each([
    ["a letter between invisible characters", "​xㅤ"],
    ["Zalgo with a base", ZALGO],
    ["an emoji", FAMILY],
    ["punctuation", "?"],
  ])("accepts %s", (_, text) => {
    expect(hasVisibleText(text)).toBe(true);
  });

  it("strips the invisible characters", () => {
    expect(visibleText("​Go⠀ nowㅤ")).toBe("Gonow");
  });
});

describe("normalizedLabel", () => {
  it.each([
    ["case", "Deploy", "deploy"],
    ["surrounding and repeated whitespace", "  Roll   back\t", "roll back"],
    ["zero-width characters", "De​ploy", "deploy"],
    ["compatibility forms", "Ｄeploy", "deploy"],
    ["a braille blank", "Go⠀", "go"],
  ])("folds %s", (_, text, normalized) => {
    expect(normalizedLabel(text)).toBe(normalized);
  });

  it("treats a composed and a decomposed accent as the same label", () => {
    expect(normalizedLabel("Café")).toBe(normalizedLabel(`Caf${E_ACUTE}`));
  });
});

describe("VisibleLabelSchema", () => {
  const decode = Schema.decodeUnknownEither(VisibleLabelSchema(3));

  it("accepts visible labels up to the grapheme cap", () => {
    expect(Either.isRight(decode(`${FAMILY}${FLAG}${E_ACUTE}`))).toBe(true);
  });

  it("names the missing visible text", () => {
    expect(
      Either.match(decode("ㅤ​"), {
        onLeft: (error) => error.message,
        onRight: () => "",
      }),
    ).toContain("Labels need visible text");
  });

  it("names the grapheme cap", () => {
    expect(
      Either.match(decode("abcd"), { onLeft: (error) => error.message, onRight: () => "" }),
    ).toContain("Keep this to 3 characters or fewer");
  });
});
