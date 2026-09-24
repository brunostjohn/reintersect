import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Exit, Redacted, TestClock } from "effect";
import { parseGranolaWebhook, verifyGranolaSignature } from "#services/webhooks/granola";

const SIGNING_KEY = Buffer.from("granola-signing-key-fixture");
const ENCODED_SECRET = SIGNING_KEY.toString("base64");
const SECRET = Redacted.make(`whsec_${ENCODED_SECRET}`);
const WEBHOOK_ID = "whd_01JB7Q";
const NOW_MS = Date.parse("2026-09-17T12:00:00.000Z");
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const STALE_TIMESTAMP = String(Math.floor(NOW_MS / 1000) - 600);

const EVENT = {
  event_id: "evt_01JB7Q",
  event_type: "note.generated",
  note_id: "note_01JB7Q",
  occurred_at: "2026-09-17T11:59:12.000Z",
};

const BODY = JSON.stringify(EVENT);

interface SignatureOptions {
  readonly body: string;
  readonly timestamp: string;
}

const signatureFor = ({ body, timestamp }: SignatureOptions) =>
  `v1,${createHmac("sha256", SIGNING_KEY)
    .update(`${WEBHOOK_ID}.${timestamp}.${body}`)
    .digest("base64")}`;

const headersFor = ({ body, timestamp }: SignatureOptions) => ({
  "webhook-id": WEBHOOK_ID,
  "webhook-timestamp": timestamp,
  "webhook-signature": signatureFor({ body, timestamp }),
});

const request = (body: string, headers: Record<string, string>) =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/integrations/granola/webhook/integration-1", {
      method: "POST",
      headers,
      body,
    }),
  );

const parseWith = (body: string, headers: Record<string, string>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* parseGranolaWebhook(SECRET);
  }).pipe(Effect.provideService(HttpServerRequest.HttpServerRequest, request(body, headers)));

describe("parseGranolaWebhook", () => {
  it.effect("accepts and decodes a delivery signed with the stored secret", () =>
    Effect.gen(function* () {
      const event = yield* parseWith(BODY, headersFor({ body: BODY, timestamp: TIMESTAMP }));

      expect(event.event_type).toBe("note.generated");
      expect(event.note_id).toBe("note_01JB7Q");
      expect(event.event_id).toBe("evt_01JB7Q");
    }),
  );

  it.effect("accepts a delivery when one of several offered signatures matches", () =>
    Effect.gen(function* () {
      const stale = createHmac("sha256", Buffer.from("rotated-away"))
        .update(`${WEBHOOK_ID}.${TIMESTAMP}.${BODY}`)
        .digest("base64");

      const event = yield* parseWith(BODY, {
        "webhook-id": WEBHOOK_ID,
        "webhook-timestamp": TIMESTAMP,
        "webhook-signature": `v1,${stale} ${signatureFor({ body: BODY, timestamp: TIMESTAMP })}`,
      });

      expect(event.note_id).toBe("note_01JB7Q");
    }),
  );

  it.effect("rejects a body that was changed after signing", () =>
    Effect.gen(function* () {
      const tampered = JSON.stringify({ ...EVENT, note_id: "note_someone_elses" });

      const exit = yield* Effect.exit(
        parseWith(tampered, headersFor({ body: BODY, timestamp: TIMESTAMP })),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("SignatureMismatch");
      expect(exit.toString()).not.toContain(ENCODED_SECRET);
      expect(exit.toString()).not.toContain("note_someone_elses");
    }),
  );

  it.effect("rejects a correctly signed delivery whose timestamp is outside the tolerance", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        parseWith(BODY, headersFor({ body: BODY, timestamp: STALE_TIMESTAMP })),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("TimestampOutsideTolerance");
    }),
  );

  it.effect("rejects a delivery that is missing the standard webhook headers", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(parseWith(BODY, { "webhook-id": WEBHOOK_ID }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("MissingSignatureHeaders");
    }),
  );

  it.effect("rejects a correctly signed payload whose shape it does not model", () =>
    Effect.gen(function* () {
      const body = JSON.stringify({ event_id: "evt_01JB7Q", event_type: "note.summarised" });

      const exit = yield* Effect.exit(parseWith(body, headersFor({ body, timestamp: TIMESTAMP })));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit.toString()).toContain("PayloadDidNotMatchSchema");
    }),
  );
});

describe("verifyGranolaSignature", () => {
  it("accepts a secret stored without the whsec prefix", () => {
    const verified = verifyGranolaSignature({
      secret: Redacted.make(ENCODED_SECRET),
      webhookId: WEBHOOK_ID,
      timestamp: TIMESTAMP,
      signatures: signatureFor({ body: BODY, timestamp: TIMESTAMP }),
      body: BODY,
      nowMs: NOW_MS,
    });

    expect(Either.isRight(verified)).toBe(true);
  });
});
