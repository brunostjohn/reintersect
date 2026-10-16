import { Array, Clock, Effect, Either, Option, pipe, String } from "effect";
import { ReintersectAppConfigurationError, ReintersectAppSignatureError } from "./errors";

const SECRET_PREFIX = "whsec_";
const SIGNATURE_PREFIX = "v1,";
const TOLERANCE_MILLISECONDS = 5 * 60 * 1000;
const MIN_SECRET_BYTES = 24;
const MAX_SECRET_BYTES = 64;
const HMAC = { name: "HMAC", hash: "SHA-256" } as const;

const WEBHOOK_ID_HEADER = "webhook-id";
const WEBHOOK_TIMESTAMP_HEADER = "webhook-timestamp";
export const WEBHOOK_SIGNATURE_HEADER = "webhook-signature";

export interface SignDeliveryOptions {
  readonly secret: string;
  readonly webhookId: string;
  readonly timestamp: number;
  readonly body: string;
}

export interface VerifyDeliveryOptions {
  readonly secret: string;
  readonly headers: Headers;
  readonly body: string;
}

const encodeBase64 = (bytes: Uint8Array) => btoa(globalThis.String.fromCharCode(...bytes));

const decodeBase64 = (encoded: string) =>
  Either.try(() => Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)));

const invalidSecret = () =>
  new ReintersectAppConfigurationError({
    message: "REINTERSECT_APP_SIGNING_SECRET is not a valid whsec_ signing secret.",
    variable: "REINTERSECT_APP_SIGNING_SECRET",
  });

const secretBytes = (secret: string) => {
  const encoded = secret.startsWith(SECRET_PREFIX) ? secret.slice(SECRET_PREFIX.length) : secret;

  return pipe(
    decodeBase64(encoded),
    Either.filterOrLeft(
      (bytes) =>
        encodeBase64(bytes) === encoded &&
        bytes.length >= MIN_SECRET_BYTES &&
        bytes.length <= MAX_SECRET_BYTES,
      invalidSecret,
    ),
    Either.mapLeft(invalidSecret),
  );
};

const importKey = (secret: string, usage: "sign" | "verify") =>
  Effect.flatMap(secretBytes(secret), (bytes) =>
    Effect.tryPromise({
      try: () => crypto.subtle.importKey("raw", bytes, HMAC, false, [usage]),
      catch: invalidSecret,
    }),
  );

const signedContent = (webhookId: string, timestamp: string | number, body: string) =>
  new TextEncoder().encode(`${webhookId}.${timestamp}.${body}`);

const signatureFailure = (reason: ReintersectAppSignatureError["reason"]) =>
  new ReintersectAppSignatureError({ message: "The delivery signature is invalid.", reason });

const requiredHeader = (headers: Headers, name: string) =>
  pipe(Option.fromNullable(headers.get(name)), Option.filter(String.isNonEmpty));

const offeredSignatures = (header: string) =>
  pipe(
    header.split(" "),
    Array.filterMap((offered) =>
      offered.startsWith(SIGNATURE_PREFIX)
        ? Either.getRight(decodeBase64(offered.slice(SIGNATURE_PREFIX.length)))
        : Option.none(),
    ),
  );

const checkTimestamp = (timestamp: string) =>
  Effect.gen(function* () {
    if (!/^[0-9]{1,12}$/u.test(timestamp)) return yield* signatureFailure("InvalidTimestamp");

    const nowMilliseconds = yield* Clock.currentTimeMillis;

    if (Math.abs(nowMilliseconds - Number(timestamp) * 1000) > TOLERANCE_MILLISECONDS) {
      return yield* signatureFailure("TimestampOutsideTolerance");
    }
    return Number(timestamp);
  });

export const verifyDelivery = Effect.fn("ReintersectApp.verifyDelivery")(function* ({
  body,
  headers,
  secret,
}: VerifyDeliveryOptions) {
  const key = yield* importKey(secret, "verify");
  const fields = yield* Option.all({
    webhookId: requiredHeader(headers, WEBHOOK_ID_HEADER),
    timestamp: requiredHeader(headers, WEBHOOK_TIMESTAMP_HEADER),
    signatures: requiredHeader(headers, WEBHOOK_SIGNATURE_HEADER),
  }).pipe(Effect.mapError(() => signatureFailure("MissingHeaders")));
  const timestamp = yield* checkTimestamp(fields.timestamp);

  const content = signedContent(fields.webhookId, fields.timestamp, body);
  const matched = yield* Effect.exists(offeredSignatures(fields.signatures), (signature) =>
    Effect.tryPromise({
      try: () => crypto.subtle.verify(HMAC, key, signature, content),
      catch: () => signatureFailure("SignatureMismatch"),
    }),
  );

  if (!matched) return yield* signatureFailure("SignatureMismatch");
  return { webhookId: fields.webhookId, timestamp };
});

export const signDelivery = Effect.fn("ReintersectApp.signDelivery")(function* ({
  body,
  secret,
  timestamp,
  webhookId,
}: SignDeliveryOptions) {
  const key = yield* importKey(secret, "sign");
  const signature = yield* Effect.tryPromise({
    try: () => crypto.subtle.sign(HMAC, key, signedContent(webhookId, timestamp, body)),
    catch: invalidSecret,
  });

  return `${SIGNATURE_PREFIX}${encodeBase64(new Uint8Array(signature))}`;
});
