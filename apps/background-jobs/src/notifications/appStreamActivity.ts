import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { UlidSchema } from "@reintersect/effect/schema";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { appStreamSignals } from "#activity/signals/apps";
import { createNotificationEpisode } from "#lib/notifications/index";
import { APP_STREAM_SELECT, buildAppStreamContent } from "#notifications/appStreamActivityContent";
import { loadAppStreamEpisode } from "#notifications/appStreamActivityLoader";
import {
  resolveAppStreamEpisodeCreators,
  resolveAppStreamRecipients,
} from "#notifications/appStreamRecipients";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";

const APP_STREAM_DIGEST_TIMING = {
  maximumDuration: Duration.minutes(30),
  quietPeriod: Duration.minutes(10),
};

const APP_STREAM_LOOKBACK_MS = Duration.toMillis(APP_STREAM_DIGEST_TIMING.maximumDuration);

const APP_STREAM_INSTANT_TIMING = {
  maximumDuration: Duration.zero,
  quietPeriod: Duration.zero,
};

const APP_STREAM_DIGEST_SCHEDULE = {
  alertOnUpdate: false,
  initial: APP_STREAM_DIGEST_TIMING,
  subsequent: APP_STREAM_DIGEST_TIMING,
};

const APP_STREAM_INSTANT_SCHEDULE = {
  alertOnUpdate: true,
  initial: APP_STREAM_INSTANT_TIMING,
  subsequent: APP_STREAM_INSTANT_TIMING,
};

export const AppStreamActivityNotification = createNotificationEpisode({
  id: "app-stream-activity",
  activity: appStreamSignals,
  payload: Schema.Struct({
    appStreamId: Schema.String,
    delivery: Schema.Literal("digest", "instant"),
    eventId: UlidSchema,
    postId: Schema.String,
    replyId: Schema.NullOr(Schema.String),
    teamId: Schema.String,
  }),
  digest: ({ delivery }) =>
    delivery === "instant" ? APP_STREAM_INSTANT_SCHEDULE : APP_STREAM_DIGEST_SCHEDULE,
  membersToNotify: Effect.fn("AppStreamActivityNotification.membersToNotify")(function* ({
    appStreamId,
    postId,
    replyId,
    teamId,
  }) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findFirst({
      where: { appStreamId, id: postId, promotedAt: null },
      select: { id: true },
    });
    if (!post) return [];
    if (replyId) {
      const reply = yield* db.teamMessageBoardPostComment.findFirst({
        where: { id: replyId, postId },
        select: { id: true },
      });
      if (!reply) return [];
    }

    const now = yield* Clock.currentTimeMillis;
    return yield* resolveAppStreamRecipients({ appStreamId, now: new Date(now), teamId });
  }),
  membersToCreate: (memberIds, { appStreamId, eventId }) =>
    resolveAppStreamEpisodeCreators({ appStreamId, eventId, memberIds }),
  membersToCreateAtInsert: (memberIds, { appStreamId, eventId }) =>
    resolveAppStreamEpisodeCreators({ appStreamId, eventId, memberIds }),
  extractActivity: ({ eventId }) =>
    Effect.sync(() => ({ id: eventId, occurredAt: decodeUlidTime(eventId) })),
  extractGroupId: ({ appStreamId }) => Effect.succeed(appStreamId),
  filterAlertRecipients: (memberIds, { teamId }) =>
    filterCircleNotificationAlertRecipients({ memberIds, teamId }),
  createFirst: Effect.fn("AppStreamActivityNotification.createFirst")(function* ({
    appStreamId,
    delivery,
    eventId,
    postId,
    replyId,
  }) {
    const db = yield* PrismaService;

    const [stream, post, reply] = yield* Effect.all([
      db.appStream.findUniqueOrThrow({ where: { id: appStreamId }, select: APP_STREAM_SELECT }),
      db.teamMessageBoardPost.findFirstOrThrow({
        where: { appStreamId, id: postId, promotedAt: null },
        select: { aiGeneratedTitle: true, content: true, createdAt: true },
      }),
      replyId
        ? db.teamMessageBoardPostComment.findFirstOrThrow({
            where: { id: replyId, postId },
            select: { content: true, createdAt: true },
          })
        : Effect.succeed(null),
    ]);
    const latest = reply
      ? { content: reply.content, kind: "reply" as const, occurredAt: reply.createdAt }
      : { content: post.content, kind: "conversation" as const, occurredAt: post.createdAt };
    const title = post.aiGeneratedTitle ?? "";

    return yield* buildAppStreamContent({
      delivery,
      episode: {
        conversationCount: 1,
        conversations: [{ postId, title }],
        eventCount: 1,
        latest: { ...latest, postId, title },
        newConversationCount: reply ? 0 : 1,
      },
      firstActivityId: eventId,
      stream,
      throughActivityId: eventId,
    });
  }),
  createDigested: Effect.fn("AppStreamActivityNotification.createDigested")(function* ({
    current,
    payload: { appStreamId, delivery },
    throughActivityId,
  }) {
    const db = yield* PrismaService;

    const [stream, subscription] = yield* Effect.all([
      db.appStream.findUnique({ where: { id: appStreamId }, select: APP_STREAM_SELECT }),
      db.appStreamSubscription.findFirst({
        where: { appStreamId, teamMember: { memberId: current.memberId } },
        select: { lastSeenAt: true, subscribed: true },
      }),
    ]);
    if (!stream || stream.revokedAt) return;
    if (subscription?.subscribed === false) return;

    const through = decodeUlidTime(throughActivityId);
    const episode = yield* loadAppStreamEpisode({
      after: subscription?.lastSeenAt ?? undefined,
      appStreamId,
      from: new Date(
        Math.max(decodeUlidTime(current.firstActivityId), through - APP_STREAM_LOOKBACK_MS),
      ),
      through: new Date(through),
    });
    if (Option.isNone(episode)) return;
    if (episode.value.latest.occurredAt.getTime() <= decodeUlidTime(current.throughActivityId)) {
      return;
    }

    return yield* buildAppStreamContent({
      delivery,
      episode: episode.value,
      firstActivityId: current.firstActivityId,
      stream,
      throughActivityId,
    });
  }),
});
