import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppStreamEventPayloadSchema,
} from "@reintersect/api/apps";
import type { AppStreamInvalidPayloadError } from "#appStreams/errors";
import type { AppStreamEvent } from "#appStreams/types";
import { HttpApiBuilder } from "@effect/platform";
import {
  CurrentReintersectAppInstall,
  ReintersectAppApi,
  ReintersectAppCircleNotFoundError,
  ReintersectAppStreamEventSchema,
  ReintersectAppStreamInvalidPayloadError,
  ReintersectAppStreamRevokedError,
  ReintersectAppStreamsSendEventError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appInstallReachesCircle } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Duration, Effect, Match, Option, Schema } from "effect";
import { afterIngest } from "#appStreams/afterIngest";
import { findIdempotentResponse, rememberIdempotentResponse } from "#appStreams/idempotency";
import { AppStreamIngest } from "#appStreams/ingest";
import { ensureInstallAppStream } from "#appStreams/installStream";
import { INVALID_PAYLOAD_MESSAGES, INVALID_PAYLOAD_REASONS } from "#appStreams/rejection";
import { AppStreamEventBody } from "#appStreams/types";
import { reintersectApiErrorFields } from "#public/errors";
import { consumeTokenBudget } from "#public/rateLimit";
import { sanitizeAppApiFailures } from "./failures";
import { requireAppScope } from "./scopes";

const APP_STREAM_EVENTS_PER_WINDOW = 60;
const APP_STREAM_EVENT_WINDOW = Duration.minutes(1);

const StreamEventJson = Schema.parseJson(ReintersectAppStreamEventSchema);

const circleNotFound = (circleId: string) =>
  new ReintersectAppCircleNotFoundError({
    ...reintersectApiErrorFields("The circle does not exist or this app cannot reach it.", [
      "circleId",
    ]),
    circleIds: [circleId],
  });

const streamRevoked = () =>
  new ReintersectAppStreamRevokedError(
    reintersectApiErrorFields("This app's stream in the circle was revoked."),
  );

const invalidPayload = ({ reason }: AppStreamInvalidPayloadError) =>
  Match.value(reason).pipe(
    Match.when(Match.is("invalid-document", "unsupported-node", "empty"), (known) =>
      Effect.fail(
        new ReintersectAppStreamInvalidPayloadError({
          ...reintersectApiErrorFields(INVALID_PAYLOAD_MESSAGES[known], ["content"]),
          reason: INVALID_PAYLOAD_REASONS[known],
        }),
      ),
    ),
    Match.orElse((other) => Effect.dieMessage(`Unexpected app stream payload reason ${other}`)),
  );

interface SendAppStreamEventOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppStreamEventPayloadSchema.Type;
}

const sendAppStreamEvent = Effect.fn("appStreams.sendAppEvent")(function* ({
  principal,
  payload,
}: SendAppStreamEventOptions) {
  const db = yield* PrismaService;
  const ingest = yield* AppStreamIngest;

  yield* requireAppScope(principal, "replies:write");

  const circle = yield* db.team.findFirst({
    where: { id: payload.circleId, orgId: principal.workspaceId },
    select: { id: true, visibility: true, external: true },
  });
  const reachable = yield* Option.match(Option.fromNullable(circle), {
    onNone: () => Effect.succeed(false),
    onSome: (found) => appInstallReachesCircle({ installId: principal.installId, circle: found }),
  });

  if (!reachable) return yield* circleNotFound(payload.circleId);

  yield* assertCircleWritableViaPrisma(payload.circleId).pipe(
    Effect.catchTag("ConnectCircleReadOnlyError", () => circleNotFound(payload.circleId)),
  );

  const stream = yield* ensureInstallAppStream({
    installId: principal.installId,
    teamId: payload.circleId,
  });

  if (stream.revokedAt !== null) return yield* streamRevoked();

  yield* consumeTokenBudget({
    key: `apps:streams:${stream.id}`,
    limit: APP_STREAM_EVENTS_PER_WINDOW,
    window: APP_STREAM_EVENT_WINDOW,
    message: "This app sent too many stream events. Try again soon.",
    unavailableMessage: "App streams are temporarily unavailable.",
  });

  const event = {
    source: "app",
    title: Option.fromNullable(payload.title),
    body: Option.match(Option.fromNullable(payload.content), {
      onNone: () => AppStreamEventBody.Markdown({ markdown: payload.markdown ?? "" }),
      onSome: (document) => AppStreamEventBody.Document({ document }),
    }),
    threadKey: Option.fromNullable(payload.threadKey),
    persona: {
      displayName: Option.fromNullable(payload.persona?.name),
      avatarUrl: Option.fromNullable(payload.persona?.avatarUrl),
    },
    idempotencyKey: Option.fromNullable(payload.idempotencyKey),
  } satisfies AppStreamEvent;
  const cached = Option.flatMap(
    yield* findIdempotentResponse(stream.id, event.idempotencyKey),
    Schema.decodeOption(StreamEventJson),
  );

  if (Option.isSome(cached)) return cached.value;

  const result = yield* ingest.ingest({ stream, event }).pipe(
    Effect.catchTags({
      AppStreamRevokedError: streamRevoked,
      AppStreamNotFoundError: () => circleNotFound(payload.circleId),
      AppStreamInvalidPayloadError: invalidPayload,
    }),
  );
  const response = {
    conversationId: result.postId,
    url: getConversationPermalink({
      origin: appUrl,
      teamSlug: stream.team.slug,
      postId: result.postId,
    }),
    created: result.created,
  };

  yield* rememberIdempotentResponse({
    streamId: stream.id,
    idempotencyKey: event.idempotencyKey,
    body: yield* Schema.encode(StreamEventJson)(response).pipe(Effect.orDie),
  });
  yield* afterIngest({ stream, event, result });

  return response;
});

export const ReintersectAppStreamsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "streams",
  (handlers) =>
    handlers.handle("sendEvent", ({ payload }) =>
      Effect.flatMap(CurrentReintersectAppInstall, (principal) =>
        sendAppStreamEvent({ principal, payload }),
      ).pipe(sanitizeAppApiFailures(ReintersectAppStreamsSendEventError)),
    ),
);
