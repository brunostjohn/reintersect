import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { encodeJobPayload } from "#jobRegistry";

describe("encodeJobPayload", () => {
  it.effect("encodes the payload with the selected job schema", () =>
    Effect.gen(function* () {
      const payload = yield* encodeJobPayload("send-verification-otp", {
        email: "person@example.com",
        otp: "123456",
      });

      expect(payload).toEqual({ email: "person@example.com", otp: "123456" });
    }),
  );

  it.effect("encodes a chat import channel fold payload", () =>
    Effect.gen(function* () {
      const payload = yield* encodeJobPayload("chat-import-fold", {
        importId: "import-1",
        channelId: "C_INC",
      });

      expect(payload).toEqual({ importId: "import-1", channelId: "C_INC" });
    }),
  );

  it.effect("rejects a payload belonging to a different job", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        encodeJobPayload("sync-post-to-meilisearch", {
          email: "person@example.com",
          otp: "123456",
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
