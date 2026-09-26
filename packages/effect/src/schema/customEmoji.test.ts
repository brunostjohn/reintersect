import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  CUSTOM_EMOJI_NAME_MAX_LENGTH,
  CUSTOM_EMOJI_SHORTCODE_PATTERN,
  CustomEmojiNameSchema,
} from "./customEmoji";

const decodeName = Schema.decodeUnknownEither(CustomEmojiNameSchema);

describe("CustomEmojiNameSchema", () => {
  it("trims and lowercases a name before checking it", () => {
    expect(decodeName("  Party-Parrot ")).toStrictEqual(Either.right("party-parrot"));
  });

  it("accepts digits, underscores and hyphens at both length bounds", () => {
    expect(decodeName("ok")).toStrictEqual(Either.right("ok"));
    expect(decodeName("a_1".padEnd(CUSTOM_EMOJI_NAME_MAX_LENGTH, "z"))).toStrictEqual(
      Either.right("a_1".padEnd(CUSTOM_EMOJI_NAME_MAX_LENGTH, "z")),
    );
  });

  it("rejects names that are too short or too long", () => {
    expect(Either.isLeft(decodeName("a"))).toBe(true);
    expect(Either.isLeft(decodeName(" a "))).toBe(true);
    expect(Either.isLeft(decodeName("a".repeat(CUSTOM_EMOJI_NAME_MAX_LENGTH + 1)))).toBe(true);
  });

  it("rejects spaces, accents and colons", () => {
    expect(Either.isLeft(decodeName("has space"))).toBe(true);
    expect(Either.isLeft(decodeName("émoji"))).toBe(true);
    expect(Either.isLeft(decodeName(":parrot:"))).toBe(true);
  });

  it("accepts plus signs and dots", () => {
    expect(decodeName("c++")).toStrictEqual(Either.right("c++"));
    expect(decodeName("v1.2")).toStrictEqual(Either.right("v1.2"));
    expect(decodeName("Ship.It")).toStrictEqual(Either.right("ship.it"));
  });

  it("still rejects spaces, accents and colons alongside the wider charset", () => {
    expect(Either.isLeft(decodeName("c ++"))).toBe(true);
    expect(Either.isLeft(decodeName("v1.é"))).toBe(true);
    expect(Either.isLeft(decodeName("ship:it"))).toBe(true);
  });

  it("encodes a decoded name unchanged", () => {
    const name = Schema.decodeUnknownSync(CustomEmojiNameSchema)("Party-Parrot");

    expect(Schema.encodeSync(CustomEmojiNameSchema)(name)).toBe("party-parrot");
  });
});

describe("CUSTOM_EMOJI_SHORTCODE_PATTERN", () => {
  it("matches a shortcode whose name uses dots and plus signs", () => {
    expect(":ship.it:".match(CUSTOM_EMOJI_SHORTCODE_PATTERN)?.[1]).toBe("ship.it");
    expect("ping :c++: now".match(CUSTOM_EMOJI_SHORTCODE_PATTERN)?.[1]).toBe("c++");
  });
});
