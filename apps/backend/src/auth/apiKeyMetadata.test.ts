import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { normalizeApiKeyCreateMetadata } from "./apiKeyMetadata";

const MEMBER_ID = createId();

describe("API key metadata normalization", () => {
  it.effect("defaults absent create access while retaining the required member scope", () =>
    Effect.gen(function* () {
      expect(yield* normalizeApiKeyCreateMetadata({}, MEMBER_ID)).toEqual({
        access: "read",
        memberId: MEMBER_ID,
      });
    }),
  );

  it.effect("keeps canonical create access and overwrites caller-supplied scope", () =>
    Effect.gen(function* () {
      expect(
        yield* normalizeApiKeyCreateMetadata(
          { access: "readWrite", memberId: createId() },
          MEMBER_ID,
        ),
      ).toEqual({
        access: "readWrite",
        memberId: MEMBER_ID,
      });
    }),
  );

  it.effect("maps invalid metadata to an HTTP 400 API error", () =>
    Effect.gen(function* () {
      const invalidValues = [
        { access: "readOnly" },
        { access: "write" },
        { access: "Admin", memberId: MEMBER_ID },
        { access: 42 },
      ];

      yield* Effect.forEach(
        invalidValues,
        Effect.fn("auth.apiKey.testInvalidMetadata")(function* (value) {
          const error = yield* normalizeApiKeyCreateMetadata(value, MEMBER_ID).pipe(Effect.flip);

          expect(error.name).toBe("APIError");
          expect(error.statusCode).toBe(400);
          expect(error.body?.message).toBe("Invalid API key metadata");
        }),
        { discard: true },
      );
    }),
  );
});
