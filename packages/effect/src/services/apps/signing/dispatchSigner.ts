import type { AppDispatchDirection, AppSignatureFailure } from "./errors";
import type { AppDispatchRequest, VerifyAppDispatchOptions } from "./types";
import { Headers } from "@effect/platform";
import {
  REINTERSECT_APP_DISPATCH_ID_HEADER,
  REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER,
  REINTERSECT_APP_DISPATCH_TARGET_HEADER,
  REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER,
  reintersectAppDispatchCanonicalString,
} from "@reintersect/api/apps/runtime";
import { Clock, Effect, Either, Option } from "effect";
import { AppDispatchSignatureError } from "./errors";
import { configuredHmacKey } from "./keys";
import { checkTimestamp, hmacSha256, matchesAnyDigest, requiredHeader } from "./signatures";

interface VerifyDispatchWithOptions extends VerifyAppDispatchOptions {
  readonly key: Buffer;
  readonly direction: AppDispatchDirection;
}

const signDispatch = (key: Buffer, request: AppDispatchRequest) => ({
  [REINTERSECT_APP_DISPATCH_ID_HEADER]: request.webhookId,
  [REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER]: request.timestamp,
  [REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER]: hmacSha256(
    key,
    reintersectAppDispatchCanonicalString(request),
  ).toString("base64"),
  [REINTERSECT_APP_DISPATCH_TARGET_HEADER]: request.target,
});

const verifyDispatch = Effect.fn("appDispatchSigner.verify")(function* (
  options: VerifyDispatchWithOptions,
) {
  const headers = Headers.fromInput(options.headers);
  const failure = (reason: AppSignatureFailure) =>
    new AppDispatchSignatureError({ direction: options.direction, reason });

  const fields = yield* Option.all({
    webhookId: requiredHeader(headers, REINTERSECT_APP_DISPATCH_ID_HEADER),
    timestamp: requiredHeader(headers, REINTERSECT_APP_DISPATCH_TIMESTAMP_HEADER),
    signature: requiredHeader(headers, REINTERSECT_APP_DISPATCH_SIGNATURE_HEADER),
    target: requiredHeader(headers, REINTERSECT_APP_DISPATCH_TARGET_HEADER),
  }).pipe(Either.fromOption(() => failure("MissingHeaders")));
  const nowMs = yield* Clock.currentTimeMillis;
  const timestamp = yield* checkTimestamp({ timestamp: fields.timestamp, nowMs }).pipe(
    Either.mapLeft(failure),
  );

  const expected = hmacSha256(
    options.key,
    reintersectAppDispatchCanonicalString({
      method: options.method,
      path: options.path,
      ...fields,
    }),
  );

  if (!matchesAnyDigest([expected], [Buffer.from(fields.signature, "base64")]))
    return yield* failure("SignatureMismatch");

  return { webhookId: fields.webhookId, timestamp, target: fields.target };
});

export class AppDispatchSigner extends Effect.Service<AppDispatchSigner>()(
  "@reintersect/effect/AppDispatchSigner",
  {
    effect: Effect.gen(function* () {
      const dispatchKey = yield* configuredHmacKey("APP_DISPATCH_HMAC_KEY");
      const callbackKey = yield* configuredHmacKey("APP_RUNTIME_CALLBACK_KEY");

      return {
        dispatchHeaders: (request: AppDispatchRequest) => signDispatch(dispatchKey, request),
        verifyDispatch: (options: VerifyAppDispatchOptions) =>
          verifyDispatch({ ...options, key: dispatchKey, direction: "dispatch" }),
        callbackHeaders: (request: AppDispatchRequest) => signDispatch(callbackKey, request),
        verifyCallback: (options: VerifyAppDispatchOptions) =>
          verifyDispatch({ ...options, key: callbackKey, direction: "callback" }),
      };
    }),
  },
) {}
