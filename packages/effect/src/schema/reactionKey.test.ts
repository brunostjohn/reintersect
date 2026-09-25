import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  CUSTOM_REACTION_KEY_PREFIX,
  customReactionKey,
  decodeReactionKey,
  encodeReactionKey,
  ReactionKeyFromString,
  reactionEmojiKind,
} from "./reactionKey";

const decodeEither = Schema.decodeUnknownEither(ReactionKeyFromString);

describe("ReactionKeyFromString", () => {
  it("round-trips a Unicode emoji", () => {
    const key = decodeReactionKey("🎉");

    expect(key).toStrictEqual({ _tag: "unicode", emoji: "🎉" });
    expect(encodeReactionKey(key)).toBe("🎉");
  });

  it("round-trips a custom emoji id", () => {
    const key = decodeReactionKey("custom:emoji-1");

    expect(key).toStrictEqual({ _tag: "custom", customEmojiId: "emoji-1" });
    expect(encodeReactionKey(key)).toBe("custom:emoji-1");
  });

  it("rejects the custom prefix without an id", () => {
    expect(Either.isLeft(decodeEither(CUSTOM_REACTION_KEY_PREFIX))).toBe(true);
  });

  it("rejects an empty key", () => {
    expect(Either.isLeft(decodeEither(""))).toBe(true);
  });
});

describe("customReactionKey", () => {
  it("builds the stored form that decodes back to the same id", () => {
    expect(customReactionKey("emoji-1")).toBe("custom:emoji-1");
    expect(decodeReactionKey(customReactionKey("emoji-1"))).toStrictEqual({
      _tag: "custom",
      customEmojiId: "emoji-1",
    });
  });
});

describe("reactionEmojiKind", () => {
  it("names Unicode emoji standard and workspace emoji custom", () => {
    expect(reactionEmojiKind(decodeReactionKey("👍"))).toBe("standard");
    expect(reactionEmojiKind(decodeReactionKey("custom:emoji-1"))).toBe("custom");
  });
});
