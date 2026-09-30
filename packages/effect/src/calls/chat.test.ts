import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import { callChatBody } from "#calls/chat";
import { CALL_CHAT_BODY_MAX_LENGTH, CALL_CHAT_TEXT_MAX_LENGTH } from "#calls/constants";
import { CallChatReactionEmoji } from "#schema/callChatReaction";

const serialized = JSON.stringify({ type: "doc", content: [] });

describe("callChatBody", () => {
  it.effect("accepts visible text within the limits and keeps the serialized document", () =>
    Effect.gen(function* () {
      const body = yield* callChatBody({ serialized, text: "  Hello everyone  " });

      expect(body).toBe(serialized);
    }),
  );

  it.effect("refuses a message with no visible text", () =>
    Effect.gen(function* () {
      const error = yield* callChatBody({ serialized, text: " \n " }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "empty" });
    }),
  );

  it.effect("refuses too much visible text or an oversized document", () =>
    Effect.gen(function* () {
      const longText = yield* callChatBody({
        serialized,
        text: "a".repeat(CALL_CHAT_TEXT_MAX_LENGTH + 1),
      }).pipe(Effect.flip);
      const bigDocument = yield* callChatBody({
        serialized: "x".repeat(CALL_CHAT_BODY_MAX_LENGTH + 1),
        text: "Hi",
      }).pipe(Effect.flip);

      expect(longText).toMatchObject({ reason: "tooLong" });
      expect(bigDocument).toMatchObject({ reason: "tooLong" });
    }),
  );
});

const decodeEmoji = Schema.decodeUnknownEither(CallChatReactionEmoji);

describe("CallChatReactionEmoji", () => {
  it("accepts one emoji, including modifier and joiner sequences, and trims it", () => {
    expect(decodeEmoji(" 👍 ")).toStrictEqual(Either.right("👍"));
    expect(Either.isRight(decodeEmoji("👍🏽"))).toBe(true);
    expect(Either.isRight(decodeEmoji("👩‍💻"))).toBe(true);
    expect(Either.isRight(decodeEmoji("❤️"))).toBe(true);
  });

  it("refuses text, empty input and more than one emoji", () => {
    expect(Either.isLeft(decodeEmoji("ok"))).toBe(true);
    expect(Either.isLeft(decodeEmoji("  "))).toBe(true);
    expect(Either.isLeft(decodeEmoji("👍👍"))).toBe(true);
    expect(Either.isLeft(decodeEmoji("👍 nice"))).toBe(true);
  });
});
