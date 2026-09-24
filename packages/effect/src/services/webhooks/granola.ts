import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import { Array, Clock, Effect, Either, Option, pipe, Redacted, Schema } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import { GranolaWebhookEventSchema } from "#services/workspaceIntegrations/adapters/granola/schemas";

const ID_HEADER = "webhook-id";
const TIMESTAMP_HEADER = "webhook-timestamp";
const SIGNATURE_HEADER = "webhook-signature";
const SIGNATURE_PREFIX = "v1,";
const SECRET_PREFIX = "whsec_";
const TOLERANCE_MS = 5 * 60 * 1000;

const signatureError = (reason: string) =>
  new WebhookSignatureError({ provider: "granola", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "granola", reason });

const signingKey = (secret: Redacted.Redacted<string>) => {
  const configured = Redacted.value(secret);

  return Buffer.from(
    configured.startsWith(SECRET_PREFIX) ? configured.slice(SECRET_PREFIX.length) : configured,
    "base64",
  );
};

const offeredDigests = (signatures: string) =>
  pipe(
    signatures.split(" "),
    Array.filterMap((offered) =>
      offered.startsWith(SIGNATURE_PREFIX)
        ? Option.some(Buffer.from(offered.slice(SIGNATURE_PREFIX.length), "base64"))
        : Option.none(),
    ),
  );

interface VerifyGranolaSignatureOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly webhookId: string;
  readonly timestamp: string;
  readonly signatures: string;
  readonly body: string;
  readonly nowMs: number;
}

export const verifyGranolaSignature = ({
  secret,
  webhookId,
  timestamp,
  signatures,
  body,
  nowMs,
}: VerifyGranolaSignatureOptions) => {
  const sentAtSeconds = Number(timestamp);

  if (timestamp.trim().length === 0 || !Number.isInteger(sentAtSeconds))
    return Either.left(signatureError("TimestampNotAnInteger"));
  if (Math.abs(nowMs - sentAtSeconds * 1000) > TOLERANCE_MS)
    return Either.left(signatureError("TimestampOutsideTolerance"));

  const key = signingKey(secret);

  if (key.length === 0) return Either.left(signatureError("EmptySigningSecret"));

  const expected = createHmac("sha256", key).update(`${webhookId}.${timestamp}.${body}`).digest();
  const matched = offeredDigests(signatures).some(
    (offered) => offered.length === expected.length && timingSafeEqual(offered, expected),
  );

  return matched ? Either.void : Either.left(signatureError("SignatureMismatch"));
};

export const parseGranolaWebhook = Effect.fn("webhooks.granola.parse")(function* (
  secret: Redacted.Redacted<string>,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const webhookId = request.headers[ID_HEADER];
  const timestamp = request.headers[TIMESTAMP_HEADER];
  const signatures = request.headers[SIGNATURE_HEADER];

  if (webhookId === undefined || timestamp === undefined || signatures === undefined)
    return yield* signatureError("MissingSignatureHeaders");

  const body = yield* request.text.pipe(Effect.mapError(() => payloadError("UnreadableBody")));
  const nowMs = yield* Clock.currentTimeMillis;

  yield* verifyGranolaSignature({ secret, webhookId, timestamp, signatures, body, nowMs });

  const payload = yield* Effect.try({
    try: () => JSON.parse(body) as unknown,
    catch: () => payloadError("InvalidJson"),
  });

  return yield* Schema.decodeUnknown(GranolaWebhookEventSchema)(payload).pipe(
    Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
  );
});
