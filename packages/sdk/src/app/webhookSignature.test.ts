import { describe, expect, it } from "@effect/vitest";
import { Effect, TestClock } from "effect";
import { signDelivery, verifyDelivery } from "./webhookSignature";

const VECTOR_SECRET = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const VECTOR_ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const VECTOR_TIMESTAMP = 1_614_265_330;
const VECTOR_PAYLOAD = '{"test": 2432232314}';
const VECTOR_SIGNATURE = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";
const VECTOR_WRONG_SIGNATURE = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OA=";
const VECTOR_DECOY = "Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=";
const SECRET = `whsec_${VECTOR_SECRET}`;
const TOLERANCE_SECONDS = 5 * 60;

const vectorHeaders = (signature: string, timestamp = String(VECTOR_TIMESTAMP)) =>
  new Headers({
    "webhook-id": VECTOR_ID,
    "webhook-timestamp": timestamp,
    "webhook-signature": signature,
  });

const atVectorTime = <A, E>(effect: Effect.Effect<A, E>, offsetSeconds = 0) =>
  Effect.gen(function* () {
    yield* TestClock.setTime((VECTOR_TIMESTAMP + offsetSeconds) * 1000);

    return yield* effect;
  });

const reasonFor = (headers: Headers, body = VECTOR_PAYLOAD) =>
  verifyDelivery({ secret: SECRET, headers, body }).pipe(
    Effect.flip,
    Effect.map((error) => ("reason" in error ? error.reason : error._tag)),
  );

describe("delivery signatures", () => {
  it.effect("matches the Standard Webhooks reference signature with and without the prefix", () =>
    atVectorTime(
      Effect.gen(function* () {
        const options = { webhookId: VECTOR_ID, timestamp: VECTOR_TIMESTAMP, body: VECTOR_PAYLOAD };

        expect(yield* signDelivery({ ...options, secret: SECRET })).toBe(VECTOR_SIGNATURE);
        expect(yield* signDelivery({ ...options, secret: VECTOR_SECRET })).toBe(VECTOR_SIGNATURE);
      }),
    ),
  );

  it.effect("verifies the reference vector and rejects the corrupted signature and body", () =>
    atVectorTime(
      Effect.gen(function* () {
        const verified = yield* verifyDelivery({
          secret: SECRET,
          headers: vectorHeaders(VECTOR_SIGNATURE),
          body: VECTOR_PAYLOAD,
        });

        expect(verified).toEqual({ webhookId: VECTOR_ID, timestamp: VECTOR_TIMESTAMP });
        expect(yield* reasonFor(vectorHeaders(VECTOR_WRONG_SIGNATURE))).toBe("SignatureMismatch");
        expect(yield* reasonFor(vectorHeaders(VECTOR_SIGNATURE), '{"test": 2432232315}')).toBe(
          "SignatureMismatch",
        );
      }),
      60,
    ),
  );

  it.effect("accepts the valid signature among decoys and other versions", () =>
    atVectorTime(
      Effect.gen(function* () {
        const verified = yield* verifyDelivery({
          secret: SECRET,
          headers: vectorHeaders(
            [
              `v1,${VECTOR_DECOY}`,
              `v2,${VECTOR_DECOY}`,
              VECTOR_SIGNATURE,
              `v1,${VECTOR_DECOY}`,
            ].join(" "),
          ),
          body: VECTOR_PAYLOAD,
        });

        expect(verified.webhookId).toBe(VECTOR_ID);
      }),
    ),
  );

  it.effect("rejects partial, missing and out-of-window signatures", () =>
    atVectorTime(
      Effect.gen(function* () {
        const withoutId = vectorHeaders(VECTOR_SIGNATURE);

        withoutId.delete("webhook-id");
        expect(yield* reasonFor(vectorHeaders(VECTOR_SIGNATURE.slice(0, 8)))).toBe(
          "SignatureMismatch",
        );
        expect(yield* reasonFor(vectorHeaders("v1,"))).toBe("SignatureMismatch");
        expect(yield* reasonFor(vectorHeaders("v1,dawfeoifkpqwoekfpqoekf"))).toBe(
          "SignatureMismatch",
        );
        expect(yield* reasonFor(withoutId)).toBe("MissingHeaders");
        expect(yield* reasonFor(vectorHeaders(""))).toBe("MissingHeaders");
        expect(yield* reasonFor(vectorHeaders(VECTOR_SIGNATURE, "hello"))).toBe("InvalidTimestamp");
        expect(
          yield* reasonFor(
            vectorHeaders(VECTOR_SIGNATURE, String(VECTOR_TIMESTAMP - TOLERANCE_SECONDS - 1)),
          ),
        ).toBe("TimestampOutsideTolerance");
        expect(
          yield* reasonFor(
            vectorHeaders(VECTOR_SIGNATURE, String(VECTOR_TIMESTAMP + TOLERANCE_SECONDS + 1)),
          ),
        ).toBe("TimestampOutsideTolerance");
      }),
    ),
  );

  it.effect("rejects empty, non-canonical and undersized secrets as configuration errors", () =>
    atVectorTime(
      Effect.gen(function* () {
        const tagFor = (secret: string) =>
          verifyDelivery({
            secret,
            headers: vectorHeaders(VECTOR_SIGNATURE),
            body: VECTOR_PAYLOAD,
          }).pipe(
            Effect.flip,
            Effect.map((error) => error._tag),
          );
        const undersized = `whsec_${btoa(String.fromCharCode(...new Uint8Array(16).fill(1)))}`;

        expect(yield* tagFor("")).toBe("ReintersectAppConfigurationError");
        expect(yield* tagFor("whsec_")).toBe("ReintersectAppConfigurationError");
        expect(yield* tagFor("whsec_not base64!")).toBe("ReintersectAppConfigurationError");
        expect(yield* tagFor(undersized)).toBe("ReintersectAppConfigurationError");
      }),
    ),
  );
});
