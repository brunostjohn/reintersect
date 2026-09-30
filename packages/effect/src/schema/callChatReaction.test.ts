import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { CallChatReactionEmoji } from "./callChatReaction";

const decode = Schema.decodeUnknownEither(CallChatReactionEmoji);

describe("CallChatReactionEmoji", () => {
  it.each(["👍", "❤️", "👍🏽", "🏳️‍🌈"])("accepts the single emoji %s", (emoji) => {
    expect(decode(emoji)).toStrictEqual(Either.right(emoji));
  });

  it("accepts a custom emoji key", () => {
    expect(decode("custom:emoji-1")).toStrictEqual(Either.right("custom:emoji-1"));
  });

  it("trims surrounding whitespace", () => {
    expect(decode(" custom:emoji-1 ")).toStrictEqual(Either.right("custom:emoji-1"));
  });

  it.each([
    "",
    "custom:",
    "custom:not an id",
    `custom:${"a".repeat(65)}`,
    "hello",
    "👍👍",
    ":shipit:",
  ])("rejects %j", (value) => {
    expect(Either.isLeft(decode(value))).toBe(true);
  });
});
