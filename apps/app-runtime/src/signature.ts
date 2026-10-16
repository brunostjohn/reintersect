import type { ReintersectAppDispatchSignedRequest } from "@reintersect/api/apps/runtime";
import type { RuntimeKeyVariable } from "#errors";
import type { VerifiedDispatch } from "#types";
import {
  REINTERSECT_APP_DISPATCH_ID_HEADER,
  REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER,
  REINTERSECT_APP_DISPATCH_TARGET_HEADER,
  REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER,
  reintersectAppDispatchCanonicalString,
} from "@reintersect/api/apps/runtime";
import { Clock, Duration, Effect, Either, Encoding, Option, String } from "effect";
import { DispatchUnauthorized, RuntimeKeyMalformed } from "#errors";

const HMAC_KEY_BYTES = 32;
const HMAC_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;
const SIGNATURE_TOLERANCE = Duration.minutes(5);
const TIMESTAMP_PATTERN = /^[0-9]{1,12}$/;

const encoder = new TextEncoder();

export const importHmacKey = Effect.fn("appRuntime.importHmacKey")(function* (
  variable: RuntimeKeyVariable,
  encoded: string,
) {
  const bytes = yield* Either.getRight(Encoding.decodeBase64(encoded)).pipe(
    Option.filter(
      (decoded) => decoded.length === HMAC_KEY_BYTES && Encoding.encodeBase64(decoded) === encoded,
    ),
    Either.fromOption(() => new RuntimeKeyMalformed({ variable })),
  );

  return yield* Effect.promise(() =>
    crypto.subtle.importKey("raw", bytes, HMAC_ALGORITHM, false, ["sign", "verify"]),
  );
});

export const signedHeaders = Effect.fn("appRuntime.signedHeaders")(function* (
  key: CryptoKey,
  request: ReintersectAppDispatchSignedRequest,
) {
  const signature = yield* Effect.promise(() =>
    crypto.subtle.sign("HMAC", key, encoder.encode(reintersectAppDispatchCanonicalString(request))),
  );

  return {
    [REINTERSECT_APP_DISPATCH_ID_HEADER]: request.webhookId,
    [REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER]: request.timestamp,
    [REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER]: Encoding.encodeBase64(new Uint8Array(signature)),
    [REINTERSECT_APP_DISPATCH_TARGET_HEADER]: request.target,
  };
});

const presentHeader = (headers: Headers, name: string) =>
  Option.fromNullable(headers.get(name)).pipe(Option.filter(String.isNonEmpty));

const checkTimestamp = (timestamp: string, nowMs: number) =>
  Either.right(timestamp).pipe(
    Either.filterOrLeft(
      (value) => TIMESTAMP_PATTERN.test(value),
      () => new DispatchUnauthorized({ reason: "InvalidTimestamp" }),
    ),
    Either.map(Number),
    Either.filterOrLeft(
      (seconds) => Math.abs(nowMs - seconds * 1000) <= Duration.toMillis(SIGNATURE_TOLERANCE),
      () => new DispatchUnauthorized({ reason: "TimestampOutsideTolerance" }),
    ),
  );

export const verifyDispatch = Effect.fn("appRuntime.verifyDispatch")(function* (
  key: CryptoKey,
  request: Request,
) {
  const fields = yield* Option.all({
    webhookId: presentHeader(request.headers, REINTERSECT_APP_DISPATCH_ID_HEADER),
    timestamp: presentHeader(request.headers, REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER),
    signature: presentHeader(request.headers, REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER),
    target: presentHeader(request.headers, REINTERSECT_APP_DISPATCH_TARGET_HEADER),
  }).pipe(Either.fromOption(() => new DispatchUnauthorized({ reason: "MissingHeaders" })));
  const nowMs = yield* Clock.currentTimeMillis;
  const timestamp = yield* checkTimestamp(fields.timestamp, nowMs);

  const url = new URL(request.url);
  const canonical = reintersectAppDispatchCanonicalString({
    method: request.method,
    path: `${url.pathname}${url.search}`,
    webhookId: fields.webhookId,
    timestamp: fields.timestamp,
    target: fields.target,
  });
  const verified = yield* Option.match(Either.getRight(Encoding.decodeBase64(fields.signature)), {
    onNone: () => Effect.succeed(false),
    onSome: (signature) =>
      Effect.promise(() => crypto.subtle.verify("HMAC", key, signature, encoder.encode(canonical))),
  });

  if (!verified) return yield* new DispatchUnauthorized({ reason: "SignatureMismatch" });

  return {
    webhookId: fields.webhookId,
    timestamp,
    target: fields.target,
  } satisfies VerifiedDispatch;
});
