import type { AnalyticsSubject, AppStreamPayloadFormat } from "@reintersect/effect/services";
import type { AppStreamIngest } from "./ingest";
import type { AppStreamEvent } from "./types";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Duration, Effect, Match, Option, pipe } from "effect";
import { schedulePostMemoryExtraction } from "#agentMemorySync";
import { scheduleCommentSync, schedulePostSync } from "#meilisearchSync";
import { detectToolkitSlug } from "./toolkitDetection";

export interface AppStreamHookStream {
  readonly id: string;
  readonly teamId: string;
  readonly avatarKey: string | null;
  readonly avatarUrl: string | null;
  readonly avatarToolkitSlug: string | null;
  readonly delivery: "digest" | "instant";
  readonly team: { readonly slug: string; readonly orgId: string };
  readonly createdByMember: { readonly id: string; readonly userId: string } | null;
}

type AppStreamIngestResult = Effect.Effect.Success<ReturnType<AppStreamIngest["ingest"]>>;

interface AfterIngestOptions {
  readonly stream: AppStreamHookStream;
  readonly event: AppStreamEvent;
  readonly result: AppStreamIngestResult;
}

export const streamCreatorSubject = (stream: AppStreamHookStream) =>
  Option.map(
    Option.fromNullable(stream.createdByMember),
    (member) =>
      ({
        memberId: member.id,
        userId: member.userId,
        orgId: stream.team.orgId,
        circleId: stream.teamId,
      }) satisfies AnalyticsSubject,
  );

const payloadFormat = (event: AppStreamEvent) =>
  Match.value(event.source).pipe(
    Match.withReturnType<AppStreamPayloadFormat>(),
    Match.whenOr("reintersect", "app", () =>
      event.body._tag === "Document" ? "jsx" : "reintersect",
    ),
    Match.orElse((source) => source),
  );

const adoptsToolkit = (stream: AppStreamHookStream, event: AppStreamEvent) =>
  event.source !== "app" &&
  stream.avatarKey === null &&
  stream.avatarUrl === null &&
  stream.avatarToolkitSlug === null;

const adoptDetectedToolkit = Effect.fn("appStreams.adoptDetectedToolkit")(function* (
  stream: AppStreamHookStream,
  event: AppStreamEvent,
) {
  const db = yield* PrismaService;

  yield* Effect.transposeMapOption(
    pipe(
      Option.liftPredicate(event, () => adoptsToolkit(stream, event)),
      Option.flatMap(detectToolkitSlug),
    ),
    (avatarToolkitSlug) =>
      Effect.annotateCurrentSpan("appStream.detectedToolkit", avatarToolkitSlug).pipe(
        Effect.zipRight(
          db.appStream.updateMany({
            where: { id: stream.id, avatarKey: null, avatarUrl: null, avatarToolkitSlug: null },
            data: { avatarToolkitSlug },
          }),
        ),
        Effect.catchAll((cause) =>
          Effect.logWarning("Failed to adopt the detected app stream toolkit", {
            cause,
            streamId: stream.id,
          }),
        ),
      ),
  );
});

const APP_STREAM_ACTIVITY_DELAY = Duration.seconds(5);

export const afterIngest = Effect.fn("appStreams.afterIngest")(function* (
  options: AfterIngestOptions,
) {
  const schedule = yield* BackgroundJobs;
  const notify = yield* Notifications;
  const analytics = yield* AnalyticsService;

  const { stream, event, result } = options;

  yield* Option.match(result.commentId, {
    onNone: () => schedulePostSync(result.postId),
    onSome: scheduleCommentSync,
  });
  yield* schedulePostMemoryExtraction(result.postId).pipe(
    Effect.when(() => result.promoted || result.engaged),
  );
  yield* Effect.transposeMapOption(
    Option.filter(result.commentId, () => result.promoted),
    (commentId) =>
      schedule("create-comment-notifications", {
        payload: { actorId: result.actorId, commentId, mentionedMemberIds: [] },
        idempotencyKey: commentId,
        attempts: 3,
        backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
      }),
  ).pipe(
    Effect.catchTags({
      AddJobError: (cause) =>
        Effect.logWarning("Failed to schedule the app stream reply notifications", {
          cause,
          streamId: stream.id,
        }),
      GetQueueError: (cause) =>
        Effect.logWarning("Failed to schedule the app stream reply notifications", {
          cause,
          streamId: stream.id,
        }),
    }),
  );
  yield* notify("app-stream-activity", {
    payload: {
      appStreamId: stream.id,
      delivery: stream.delivery,
      eventId: result.eventId,
      postId: result.postId,
      replyId: Option.getOrNull(result.commentId),
      teamId: result.teamId,
    },
    idempotencyKey: result.eventId,
    delay: Duration.toMillis(APP_STREAM_ACTIVITY_DELAY),
  }).pipe(
    Effect.catchTag("AddNotificationError", (cause) =>
      Effect.logWarning("Failed to schedule the app stream activity", {
        cause,
        streamId: stream.id,
      }),
    ),
    Effect.when(() => !result.promoted),
  );

  yield* Effect.transposeMapOption(streamCreatorSubject(stream), (subject) =>
    analytics.forSubject(subject).capture("app_conversation_created", {
      stream_id: stream.id,
      conversation_id: result.postId,
      format: payloadFormat(event),
      has_thread_key: Option.isSome(event.threadKey),
      persona_override:
        Option.isSome(event.persona.displayName) || Option.isSome(event.persona.avatarUrl),
    }),
  ).pipe(Effect.when(() => result.created));

  yield* adoptDetectedToolkit(stream, event);
});
