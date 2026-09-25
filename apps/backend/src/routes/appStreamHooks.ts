import type { Redacted } from "effect";
import type { AppStreamHookStream } from "#appStreams/afterIngest";
import type { AppStreamHookRejection } from "#appStreams/rejection";
import type { AppStreamEvent } from "#appStreams/types";
import { RateLimiter } from "@effect/experimental";
import {
  HttpLayerRouter,
  HttpMiddleware,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { ReintersectStreamEventResponseSchema } from "@reintersect/api";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { AppStreamSigningSecret, appUrl, verifyAppStreamToken } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, FiberRef, Option, pipe, Schema } from "effect";
import { afterIngest } from "#appStreams/afterIngest";
import {
  AppStreamInvalidTokenError,
  AppStreamPayloadTooLargeError,
  AppStreamRateLimitedError,
  AppStreamRevokedError,
} from "#appStreams/errors";
import { rejectHookEvent } from "#appStreams/hookRejection";
import { findIdempotentResponse, rememberIdempotentResponse } from "#appStreams/idempotency";
import { AppStreamIngest } from "#appStreams/ingest";
import { decodeStreamEvent, parseStreamBody } from "#appStreams/sources/detect";
import {
  decodeGithubStreamEvent,
  GithubStreamOutcome,
  verifyGithubSignature,
} from "#appStreams/sources/github";

type HookFormat = "generic" | "github";

const MAX_PAYLOAD_BYTES = 262_144;
const RATE_LIMIT = 60;
const RATE_WINDOW = Duration.minutes(1);

const STREAM_INCLUDE = {
  secret: true,
  team: { select: { slug: true, orgId: true } },
  createdByMember: { select: { id: true, userId: true } },
} as const;

const jsonResponse = (body: string) =>
  HttpServerResponse.text(body, { contentType: "application/json" });

const verifiedStream = <S extends { id: string; secret: { nonce: string } | null }>(
  found: Option.Option<S>,
  { secret, token }: { readonly secret: Redacted.Redacted<string>; readonly token: string },
) =>
  Option.filter(found, (stream) =>
    pipe(
      Option.fromNullable(stream.secret),
      Option.exists(({ nonce }) =>
        verifyAppStreamToken({ secret, streamId: stream.id, nonce, token }),
      ),
    ),
  );

interface DecodeHookOutcomeOptions {
  readonly format: HookFormat;
  readonly token: string;
  readonly bytes: Uint8Array;
  readonly headers: Readonly<Record<string, string | undefined>>;
}

const decodeHookOutcome = Effect.fn("appStreams.decodeHookOutcome")(function* ({
  format,
  token,
  bytes,
  headers,
}: DecodeHookOutcomeOptions) {
  if (format === "github") {
    yield* verifyGithubSignature({
      token,
      rawBody: bytes,
      signature: Option.fromNullable(headers["x-hub-signature-256"]),
    });
  }

  const json = yield* parseStreamBody({ contentType: headers["content-type"] ?? "", bytes });

  if (format === "generic")
    return GithubStreamOutcome.Event({ event: yield* decodeStreamEvent(json) });

  const outcome = yield* decodeGithubStreamEvent({
    event: headers["x-github-event"] ?? "",
    delivery: Option.fromNullable(headers["x-github-delivery"]),
    json,
  });

  if (!GithubStreamOutcome.$is("Ignored")(outcome)) return outcome;

  return yield* decodeStreamEvent(json).pipe(
    Effect.map((event) => GithubStreamOutcome.Event({ event })),
    Effect.catchTag("AppStreamInvalidPayloadError", () => Effect.succeed(outcome)),
  );
});

const ingestHookEvent = Effect.fn("appStreams.ingestHookEvent")(function* (
  stream: AppStreamHookStream,
  event: AppStreamEvent,
) {
  const ingest = yield* AppStreamIngest;

  yield* Effect.annotateCurrentSpan({ "appStream.id": stream.id, source: event.source });

  const cached = yield* findIdempotentResponse(stream.id, event.idempotencyKey);

  if (Option.isSome(cached)) return jsonResponse(cached.value);

  const result = yield* ingest.ingest({ stream, event });
  const body = yield* Schema.encode(Schema.parseJson(ReintersectStreamEventResponseSchema))({
    ok: true,
    conversation_id: result.postId,
    url: getConversationPermalink({
      origin: appUrl,
      teamSlug: stream.team.slug,
      postId: result.postId,
    }),
    created: result.created,
  }).pipe(Effect.orDie);

  yield* Effect.annotateCurrentSpan({ created: result.created, promoted: result.promoted });
  yield* rememberIdempotentResponse({
    streamId: stream.id,
    idempotencyKey: event.idempotencyKey,
    body,
  });
  yield* afterIngest({ stream, event, result });

  return jsonResponse(body);
});

const handleHook = Effect.gen(function* () {
  const db = yield* PrismaService;
  const ratelimiter = yield* RateLimiter.RateLimiter;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const secret = yield* Effect.orDie(AppStreamSigningSecret);
  const { streamId = "", token = "" } = yield* HttpLayerRouter.params;

  const format: HookFormat = request.headers["x-github-event"] === undefined ? "generic" : "github";

  yield* FiberRef.set(HttpMiddleware.loggerDisabled, true);
  yield* Effect.annotateCurrentSpan({ format });

  const found = yield* db.appStream
    .findUnique({ where: { id: streamId }, include: STREAM_INCLUDE })
    .pipe(Effect.map(Option.fromNullable));
  const verified = verifiedStream(found, { secret, token });

  const reject = (error: AppStreamHookRejection) =>
    rejectHookEvent({ streamId, found, verified, error });

  return yield* Effect.gen(function* () {
    if (Option.isNone(verified)) return yield* new AppStreamInvalidTokenError();

    const stream = verified.value;

    yield* Effect.annotateCurrentSpan({ "appStream.id": stream.id });

    if (stream.revokedAt !== null) return yield* new AppStreamRevokedError();

    const consumeRateLimit = ratelimiter
      .consume({
        key: `app-stream::${stream.id}`,
        limit: RATE_LIMIT,
        window: RATE_WINDOW,
        tokens: 1,
        onExceeded: "fail",
        algorithm: "token-bucket",
      })
      .pipe(
        Effect.catchTag("RateLimiterError", (error) =>
          error.reason === "Exceeded"
            ? new AppStreamRateLimitedError({
                retryAfterSeconds: Math.max(1, Math.ceil(Duration.toSeconds(error.retryAfter))),
              })
            : Effect.die(error),
        ),
      );

    const outcome = yield* Effect.gen(function* () {
      if (Number(request.headers["content-length"] ?? 0) > MAX_PAYLOAD_BYTES) {
        return yield* new AppStreamPayloadTooLargeError();
      }

      const bytes = new Uint8Array(yield* Effect.orDie(request.arrayBuffer));

      if (bytes.byteLength > MAX_PAYLOAD_BYTES) return yield* new AppStreamPayloadTooLargeError();

      return yield* decodeHookOutcome({ format, token, bytes, headers: request.headers });
    }).pipe(Effect.tapError(() => consumeRateLimit));

    return yield* GithubStreamOutcome.$match(outcome, {
      Event: ({ event }) => Effect.zipRight(consumeRateLimit, ingestHookEvent(stream, event)),
      Ping: () =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) =>
            db.appStream.updateMany({
              where: {
                id: stream.id,
                OR: [{ lastEventAt: null }, { lastEventAt: { lt: new Date(now) } }],
              },
              data: { lastEventAt: new Date(now) },
            }),
          ),
          Effect.as(HttpServerResponse.unsafeJson({ ok: true, ignored: "ping" })),
        ),
      Ignored: ({ kind }) =>
        Effect.succeed(HttpServerResponse.unsafeJson({ ok: true, ignored: kind }, { status: 202 })),
    });
  }).pipe(
    Effect.catchTags({
      AppStreamNotFoundError: () => reject(new AppStreamInvalidTokenError()),
      AppStreamInvalidTokenError: reject,
      AppStreamInvalidSignatureError: reject,
      AppStreamRevokedError: reject,
      AppStreamRateLimitedError: reject,
      AppStreamPayloadTooLargeError: reject,
      AppStreamInvalidPayloadError: reject,
    }),
  );
}).pipe(Effect.orDie, Effect.withSpan("appStreams.hook"));

export const AppStreamHookRoutes = [
  HttpLayerRouter.route("POST", "/hooks/:streamId/:token", handleHook, { uninterruptible: true }),
] as const;
