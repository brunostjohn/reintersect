import { describe, expect, it } from "@effect/vitest";
import { Effect, Redacted, TestClock } from "effect";
import { AppWebhookSigner } from "#services/apps/signing/webhookSigner";

const VECTOR_SECRET = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const VECTOR_ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const VECTOR_TIMESTAMP = 1_614_265_330;
const VECTOR_PAYLOAD = '{"test": 2432232314}';
const VECTOR_SIGNATURE = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";
const VECTOR_WRONG_SIGNATURE = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OA=";
const VECTOR_DECOY = "Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=";
const SECRET = Redacted.make(`whsec_${VECTOR_SECRET}`);
const NEXT_SECRET = Redacted.make(`whsec_${Buffer.alloc(32, 3).toString("base64")}`);
const OTHER_SECRET = Redacted.make(`whsec_${Buffer.alloc(32, 4).toString("base64")}`);
const TOLERANCE_SECONDS = 5 * 60;

const vectorHeaders = (signature: string, timestamp = String(VECTOR_TIMESTAMP)) => ({
  "webhook-id": VECTOR_ID,
  "webhook-timestamp": timestamp,
  "webhook-signature": signature,
});

const atVectorTime = <A, E, R>(effect: Effect.Effect<A, E, R>, offsetSeconds = 0) =>
  Effect.gen(function* () {
    yield* TestClock.setTime((VECTOR_TIMESTAMP + offsetSeconds) * 1000);

    return yield* effect;
  }).pipe(Effect.provide(AppWebhookSigner.Default));

describe("AppWebhookSigner", () => {
  it.effect("matches the Standard Webhooks reference signature with and without the prefix", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const prefixed = yield* signer.sign({
          secrets: [SECRET],
          webhookId: VECTOR_ID,
          timestamp: VECTOR_TIMESTAMP,
          body: VECTOR_PAYLOAD,
        });
        const bare = yield* signer.sign({
          secrets: [Redacted.make(VECTOR_SECRET)],
          webhookId: VECTOR_ID,
          timestamp: VECTOR_TIMESTAMP,
          body: VECTOR_PAYLOAD,
        });

        expect(prefixed).toBe(VECTOR_SIGNATURE);
        expect(bare).toBe(VECTOR_SIGNATURE);
      }),
    ),
  );

  it.effect("verifies the reference vector and rejects the corrupted reference signature", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const verified = yield* signer.verify({
          secrets: [SECRET],
          headers: vectorHeaders(VECTOR_SIGNATURE),
          body: VECTOR_PAYLOAD,
        });
        const corrupted = yield* signer
          .verify({
            secrets: [SECRET],
            headers: vectorHeaders(VECTOR_WRONG_SIGNATURE),
            body: VECTOR_PAYLOAD,
          })
          .pipe(Effect.flip);
        const tamperedBody = yield* signer
          .verify({
            secrets: [SECRET],
            headers: vectorHeaders(VECTOR_SIGNATURE),
            body: '{"test": 2432232315}',
          })
          .pipe(Effect.flip);

        expect(verified).toEqual({ webhookId: VECTOR_ID, timestamp: VECTOR_TIMESTAMP });
        expect(corrupted).toMatchObject({ reason: "SignatureMismatch" });
        expect(tamperedBody).toMatchObject({ reason: "SignatureMismatch" });
      }),
      60,
    ),
  );

  it.effect("accepts the valid signature among decoys and other versions", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const verified = yield* signer.verify({
          secrets: [SECRET],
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
        const signer = yield* AppWebhookSigner;

        const reasonFor = (headers: Record<string, string>) =>
          signer.verify({ secrets: [SECRET], headers, body: VECTOR_PAYLOAD }).pipe(
            Effect.flip,
            Effect.map((error) => ("reason" in error ? error.reason : error._tag)),
          );
        const { "webhook-id": _id, ...withoutId } = vectorHeaders(VECTOR_SIGNATURE);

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

  it.effect("signs with every rotation secret so either side of the rotation verifies", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const headers = yield* signer.headers({
          secrets: [NEXT_SECRET, SECRET],
          webhookId: "msg_rotation",
          body: VECTOR_PAYLOAD,
          deliveryClass: "lifecycle",
          installId: "install_1",
        });
        const verifyWith = (secret: Redacted.Redacted<string>) =>
          signer.verify({ secrets: [secret], headers, body: VECTOR_PAYLOAD });

        const withPrevious = yield* verifyWith(SECRET);
        const withNext = yield* verifyWith(NEXT_SECRET);
        const withOther = yield* verifyWith(OTHER_SECRET).pipe(Effect.flip);
        const withEither = yield* signer.verify({
          secrets: [OTHER_SECRET, NEXT_SECRET],
          headers,
          body: VECTOR_PAYLOAD,
        });

        expect(headers["webhook-signature"].split(" ")).toHaveLength(2);
        expect(withPrevious.webhookId).toBe("msg_rotation");
        expect(withNext.webhookId).toBe("msg_rotation");
        expect(withOther).toMatchObject({ reason: "SignatureMismatch" });
        expect(withEither.timestamp).toBe(VECTOR_TIMESTAMP);
      }),
    ),
  );

  it.effect("builds the delivery headers from the clock and verifies them case-insensitively", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const headers = yield* signer.headers({
          secrets: [SECRET],
          webhookId: VECTOR_ID,
          body: VECTOR_PAYLOAD,
          deliveryClass: "interactive",
          installId: "install_1",
        });
        const verified = yield* signer.verify({
          secrets: [SECRET],
          headers: {
            "Webhook-Id": headers["webhook-id"],
            "Webhook-Timestamp": headers["webhook-timestamp"],
            "Webhook-Signature": headers["webhook-signature"],
          },
          body: VECTOR_PAYLOAD,
        });

        expect(headers).toEqual({
          "webhook-id": VECTOR_ID,
          "webhook-timestamp": String(VECTOR_TIMESTAMP),
          "webhook-signature": VECTOR_SIGNATURE,
          "reintersect-delivery": "interactive",
          "reintersect-install": "install_1",
        });
        expect(verified.timestamp).toBe(VECTOR_TIMESTAMP);
      }),
    ),
  );

  it.effect("rejects empty, non-canonical and undersized secrets", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const tagFor = (secret: string) =>
          signer
            .sign({
              secrets: [Redacted.make(secret)],
              webhookId: VECTOR_ID,
              timestamp: VECTOR_TIMESTAMP,
              body: VECTOR_PAYLOAD,
            })
            .pipe(
              Effect.flip,
              Effect.map((error) => error._tag),
            );

        expect(yield* tagFor("")).toBe("AppWebhookSecretInvalidError");
        expect(yield* tagFor("whsec_")).toBe("AppWebhookSecretInvalidError");
        expect(yield* tagFor("whsec_not base64!")).toBe("AppWebhookSecretInvalidError");
        expect(yield* tagFor(`whsec_${Buffer.alloc(16, 1).toString("base64")}`)).toBe(
          "AppWebhookSecretInvalidError",
        );
      }),
    ),
  );

  it.effect("generates distinct whsec_ secrets holding 32 random bytes", () =>
    atVectorTime(
      Effect.gen(function* () {
        const signer = yield* AppWebhookSigner;

        const first = Redacted.value(yield* signer.generateSecret);
        const second = Redacted.value(yield* signer.generateSecret);

        expect(first.startsWith("whsec_")).toBe(true);
        expect(Buffer.from(first.slice("whsec_".length), "base64")).toHaveLength(32);
        expect(first).not.toBe(second);
      }),
    ),
  );
});
