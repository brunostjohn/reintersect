import type { AppMessageActionContext } from "@reintersect/database/generatedClient";
import type { AppAnswerStreamEndReason } from "#services/analytics/types";
import {
  REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE,
  REINTERSECT_APP_INVOCATION_UPDATE_WINDOW,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Option, Schema } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { installAnalyticsKind } from "#services/apps/blocks/analytics";
import { RedisClientService } from "#services/redis";
import { currentDate } from "./clock";

export const APP_ANSWER_STREAM_CLOSE_JOB = "close-app-answer-stream";

const STREAM_MARKER_TTL = Duration.sum(
  REINTERSECT_APP_INVOCATION_UPDATE_WINDOW,
  Duration.minutes(5),
);

const streamKey = (invocationId: string) => `app-answer-stream:${invocationId}`;

const countKey = (invocationId: string) => `app-invocation-updates:${invocationId}`;

const CONTEXT_LEVELS = {
  Message: "message",
  Thread: "thread",
  Conversation: "conversation",
} as const satisfies Record<AppMessageActionContext, string>;

const storedCount = (value: string | null) =>
  Schema.decodeUnknownOption(Schema.NumberFromString)(value);

const openAppAnswerStream = Effect.fn("appAnswers.openStream")(function* (invocationId: string) {
  const redis = yield* RedisClientService;

  yield* redis.set(streamKey(invocationId), "1", { expire: STREAM_MARKER_TTL });
});

export const startAppAnswerStream = Effect.fn("appAnswers.startStream")(function* (
  invocationId: string,
) {
  const redis = yield* RedisClientService;

  return yield* redis.setIfAbsent(streamKey(invocationId), "1", STREAM_MARKER_TTL);
});

export const discardAppAnswerStream = Effect.fn("appAnswers.discardStream")(function* (
  invocationId: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(streamKey(invocationId));
});

export const recordAppAnswerStreamUpdate = Effect.fn("appAnswers.recordStreamUpdate")(function* (
  invocationId: string,
) {
  const redis = yield* RedisClientService;

  const count = Option.getOrElse(storedCount(yield* redis.get(countKey(invocationId))), () => 0);

  yield* redis.set(countKey(invocationId), String(count + 1), {
    expire: REINTERSECT_APP_INVOCATION_UPDATE_MAX_AGE,
  });
  yield* openAppAnswerStream(invocationId);
});

interface ActionHostRow {
  readonly targetCommentId: string | null;
  readonly targetMessageId: string | null;
}

const actionHost = Effect.fn("appAnswers.actionHost")(function* ({
  targetCommentId,
  targetMessageId,
}: ActionHostRow) {
  const db = yield* PrismaService;

  if (targetMessageId !== null) return "dm_message" as const;
  if (targetCommentId === null) return "conversation" as const;

  const entry = yield* db.circleStreamEntry.findUnique({
    where: { messageId: targetCommentId },
    select: { id: true },
  });

  return entry === null ? ("reply" as const) : ("chat_message" as const);
});

export interface EndAppAnswerStreamOptions {
  readonly invocationId: string;
  readonly reason: AppAnswerStreamEndReason;
  readonly endedAt: Date;
}

export const endAppAnswerStream = Effect.fn("appAnswers.endStream")(function* ({
  invocationId,
  reason,
  endedAt,
}: EndAppAnswerStreamOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;
  const analytics = yield* AnalyticsService;

  const run = yield* db.appInvocation.findUnique({
    where: { id: invocationId },
    select: {
      kind: true,
      name: true,
      appId: true,
      organizationId: true,
      invokerMemberId: true,
      teamId: true,
      partnerMemberId: true,
      targetCommentId: true,
      targetMessageId: true,
      context: true,
      answeredAt: true,
      invoker: { select: { userId: true } },
      install: { select: { kind: true } },
    },
  });

  if (run === null) return;

  const taken = yield* redis.getAndDelete(streamKey(invocationId));

  if (taken === null) return;

  const startedAt = run.answeredAt ?? endedAt;
  const ended = {
    reason,
    duration_ms: Math.max(0, endedAt.getTime() - startedAt.getTime()),
    ...Option.match(storedCount(yield* redis.get(countKey(invocationId))), {
      onNone: () => ({}),
      onSome: (count) => ({ update_count: count }),
    }),
  };
  const session = analytics.forSubject({
    userId: run.invoker.userId,
    memberId: run.invokerMemberId,
    orgId: run.organizationId,
    ...(run.teamId === null ? {} : { circleId: run.teamId }),
  });

  if (run.kind === "Command") {
    return yield* session.capture("app_command_stream_ended", {
      app_id: run.appId,
      command: run.name,
      command_surface: run.partnerMemberId === null ? "circle" : "dm",
      ...ended,
    });
  }

  return yield* session.capture("app_message_action_stream_ended", {
    app_id: run.appId,
    install_kind: installAnalyticsKind(run.install.kind),
    action_id: run.name,
    host: yield* actionHost(run),
    context: CONTEXT_LEVELS[run.context ?? "Message"],
    ...ended,
  });
});

export const closeLapsedAppAnswerStream = Effect.fn("appAnswers.closeLapsedStream")(function* (
  invocationId: string,
) {
  const db = yield* PrismaService;

  const now = yield* currentDate;
  const token = yield* db.appInvocationToken.findUnique({
    where: { invocationId },
    select: { respondBy: true },
  });

  yield* Effect.transposeMapOption(
    Option.fromNullable(token).pipe(Option.filter(({ respondBy }) => respondBy <= now)),
    ({ respondBy }) =>
      endAppAnswerStream({ invocationId, reason: "window_closed", endedAt: respondBy }),
  );
});
