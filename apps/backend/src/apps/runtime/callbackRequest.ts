import type { HttpServerRequest } from "@effect/platform";
import { createHash } from "node:crypto";
import { HttpServerResponse } from "@effect/platform";
import { REINTERSECT_APP_RUNTIME_CALLBACK_MAX_BYTES } from "@reintersect/api/apps/runtime";
import { AppDispatchSigner } from "@reintersect/effect/services";
import { constantTimeEquals, readCappedBody } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";

const BODY_DIGEST_PREFIX = "sha256=";
const PRIVATE_HEADERS = { "cache-control": "no-store" };

const AppRuntimeCallbackRejection = Schema.Literal(
  "Unauthorized",
  "BodyMismatch",
  "TooLarge",
  "Invalid",
);
type AppRuntimeCallbackRejection = typeof AppRuntimeCallbackRejection.Type;

class AppRuntimeCallbackRejectedError extends Schema.TaggedError<AppRuntimeCallbackRejectedError>()(
  "AppRuntimeCallbackRejectedError",
  { reason: AppRuntimeCallbackRejection },
) {}

const REJECTION_STATUS = {
  Unauthorized: 401,
  BodyMismatch: 401,
  TooLarge: 413,
  Invalid: 400,
} as const satisfies Record<AppRuntimeCallbackRejection, number>;

const rejected = (reason: AppRuntimeCallbackRejection) =>
  new AppRuntimeCallbackRejectedError({ reason });

const cappedBody = (request: HttpServerRequest.HttpServerRequest) =>
  readCappedBody(request.stream, REINTERSECT_APP_RUNTIME_CALLBACK_MAX_BYTES).pipe(
    Effect.filterOrFail(
      ({ truncated }) => !truncated,
      () => rejected("TooLarge"),
    ),
    Effect.map(({ bytes }) => Buffer.from(bytes)),
    Effect.catchTag("RequestError", () => Effect.fail(rejected("Invalid"))),
  );

const appRuntimeBodyDigest = (body: Uint8Array) =>
  `${BODY_DIGEST_PREFIX}${createHash("sha256").update(body).digest("base64url")}`;

export const readAppRuntimeCallback = Effect.fn("appRuntime.callback.read")(function* <A, I>(
  request: HttpServerRequest.HttpServerRequest,
  schema: Schema.Schema<A, I>,
) {
  const signer = yield* AppDispatchSigner;

  const verified = yield* signer
    .verifyCallback({ method: request.method, path: request.url, headers: request.headers })
    .pipe(
      Effect.catchTag("AppDispatchSignatureError", ({ reason }) =>
        Effect.logWarning("Rejected app runtime callback", { reason }).pipe(
          Effect.zipRight(Effect.fail(rejected("Unauthorized"))),
        ),
      ),
    );
  const body = yield* cappedBody(request);

  if (!constantTimeEquals(appRuntimeBodyDigest(body), verified.target)) {
    return yield* rejected("BodyMismatch");
  }

  return yield* Schema.decodeUnknown(Schema.parseJson(schema))(body.toString("utf8"), {
    onExcessProperty: "error",
  }).pipe(Effect.catchTag("ParseError", () => Effect.fail(rejected("Invalid"))));
});

export const callbackJson = (body: unknown) =>
  HttpServerResponse.json(body, { headers: PRIVATE_HEADERS });

export const callbackStatus = (status: number) =>
  HttpServerResponse.empty({ status, headers: PRIVATE_HEADERS });

export const rejectedCallback = ({ reason }: AppRuntimeCallbackRejectedError) =>
  Effect.succeed(callbackStatus(REJECTION_STATUS[reason]));
