import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { getReplyPermalink, UlidSchema } from "@reintersect/effect/schema";
import { actorIdentity, appUrl } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Array as EffectArray, Option, Schema } from "effect";
import { postActivitySignals } from "#activity/signals/conversationKinds";
import { createNotificationEpisode } from "#lib/notifications/index";
import {
  conversationTitleParts,
  inline,
  NOTIFICATION_REPLY_MAX_LENGTH,
  notificationText,
  text,
} from "#lib/notifications/notificationText";
import { resolveConversationActivityRecipients } from "#notifications/circleChat/recipients";
import { settlePaneViewedNotifications } from "#notifications/circleChat/seen";
import { withoutChatMessageViewers } from "#notifications/circleChat/viewers";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import {
  createPostActivityContent,
  resolvePostActivityEpisode,
} from "#notifications/postActivityContent";
import {
  resolvePostActivityEpisodeCreators,
  resolvePostActivityEpisodeCreatorsAtInsert,
} from "#notifications/postNotificationRecipients";
import {
  NotificationRelevanceScheduling,
  relevanceScoringEnabledForPost,
} from "#notifications/relevance";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";
import { NotificationKeys } from "#notifications/utils";

const PostActivityEpisodeDataSchema = Schema.Struct({
  firstParentReplyId: Schema.NullOr(Schema.String),
  firstReplyId: Schema.String,
  postTitle: Schema.optional(Schema.String),
});

const POST_ACTIVITY_SCHEDULE = {
  alertOnUpdate: true,
  initial: {
    maximumDuration: Duration.minutes(5),
    quietPeriod: Duration.seconds(90),
  },
  subsequent: {
    maximumDuration: Duration.minutes(5),
    quietPeriod: Duration.minutes(5),
  },
};

export const PostActivityNotification = createNotificationEpisode({
  id: "new-post-activity",
  activity: postActivitySignals,
  payload: Schema.Struct({
    eventId: UlidSchema,
    excludedMemberIds: Schema.Array(Schema.String),
    postId: Schema.String,
    repliesToId: Schema.NullOr(Schema.String),
    replyId: Schema.String,
    teamId: Schema.String,
  }),
  digest: () => POST_ACTIVITY_SCHEDULE,
  membersToNotify: ({ postId, repliesToId, replyId, teamId }, { actorId }) =>
    resolveConversationActivityRecipients({ actorId, postId, repliesToId, replyId, teamId }),
  membersToCreate: (memberIds, { eventId, excludedMemberIds, postId }) =>
    resolvePostActivityEpisodeCreators({ eventId, excludedMemberIds, memberIds, postId }),
  membersToCreateAtInsert: (memberIds, { eventId, excludedMemberIds, postId }) =>
    resolvePostActivityEpisodeCreatorsAtInsert({
      eventId,
      excludedMemberIds,
      memberIds,
      postId,
    }),
  extractActivity: ({ eventId }) =>
    Effect.map(Clock.currentTimeMillis, (observedAt) => ({
      id: eventId,
      occurredAt: Math.max(decodeUlidTime(eventId), observedAt),
    })),
  extractGroupId: ({ postId }) => Effect.succeed(postId),
  filterAlertRecipients: (
    memberIds: string[],
    { replyId, teamId }: { replyId: string; teamId: string },
  ) =>
    filterCircleNotificationAlertRecipients({ memberIds, teamId }).pipe(
      Effect.flatMap((eligible) =>
        withoutChatMessageViewers({ memberIds: eligible, messageId: replyId }),
      ),
    ),
  createFirst: Effect.fn("PostActivityNotification.createFirst")(function* ({
    eventId,
    postId,
    replyId,
  }) {
    const db = yield* PrismaService;

    const reply = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
      where: { id: replyId, postId },
      include: {
        author: { select: ACTOR_IDENTITY_SELECT },
        post: { include: { team: true } },
      },
    });
    const post = yield* Option.fromNullable(reply.post);
    const author = actorIdentity(reply.author);
    const replyAuthorFirstName = author.firstName;
    const title = yield* conversationTitleParts(post);
    const subject = yield* notificationText(
      [text(`${replyAuthorFirstName} replied to "`), title.part, text('".')],
      { type: "title" },
    );
    const body = yield* notificationText([inline(reply.content)], {
      type: "comments",
      lineBreaks: "preserve",
      maxLength: NOTIFICATION_REPLY_MAX_LENGTH,
    });
    const replyAuthors = yield* resolveReplyNotificationAuthors([
      {
        avatar: author.avatar,
        firstName: replyAuthorFirstName,
        id: author.id,
        imageTransformedAt: reply.author.member?.user.imageTransformedAt ?? null,
        kind: author.kind,
      },
    ]);

    return {
      subject: subject.plain,
      body: body.plain,
      richSubject: subject.rich,
      richBody: body.rich,
      avatar: replyAuthors[0]?.avatar,
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: reply.repliesToId,
        postId,
        replyId,
        teamSlug: post.team.slug,
      }),
      tags: ["circles", "posts"],
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(postId),
        ...(reply.repliesToId ? [NotificationKeys.reply(reply.repliesToId)] : []),
        NotificationKeys.reply(replyId),
      ],
      readKeys: [NotificationKeys.post(postId)],
      data: {
        workflow: "new-post-activity",
        workflowVariant: "single",
        browserTag: `new-post-activity:${postId}`,
        circleId: post.team.id,
        postId,
        postTitle: title.plain,
        replyCount: 1,
        threadCount: 1,
        firstActivityId: eventId,
        throughActivityId: eventId,
        firstReplyId: reply.id,
        firstParentReplyId: reply.repliesToId,
        replyAuthors,
      },
    };
  }),
  createDigested: Effect.fn("PostActivityNotification.createDigested")(function* ({
    current,
    payload: { postId },
    throughActivityId,
  }) {
    const episode = yield* resolvePostActivityEpisode({
      current,
      postId,
      throughActivityId,
    });
    if (!episode) return;
    const stableContent = yield* Schema.decodeUnknown(PostActivityEpisodeDataSchema)(current.data);

    return yield* createPostActivityContent({
      ...episode,
      ...stableContent,
      postId,
    });
  }),
  afterCreate: Effect.fn("PostActivityNotification.afterCreate")(function* (
    rows,
    { postId, replyId: burstMessageId },
    { firstActivityId, throughActivityId },
  ) {
    const db = yield* PrismaService;
    const relevance = yield* NotificationRelevanceScheduling;

    yield* settlePaneViewedNotifications({ rows, messageId: burstMessageId }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Couldn't settle activity its reader had the conversation open for", {
          cause,
          postId,
        }),
      ),
    );

    const enabled = yield* relevanceScoringEnabledForPost(postId);

    if (!enabled) return;

    const events = yield* db.teamMessageBoardPostEvent.findMany({
      where: { id: { gte: firstActivityId, lte: throughActivityId }, rootPostId: postId },
      select: { replyId: true },
      orderBy: { id: "asc" },
    });

    yield* relevance.schedule({
      notificationIds: EffectArray.map(rows, ({ id }) => id),
      postId,
      replyIds: EffectArray.filterMap(events, ({ replyId }) => Option.fromNullable(replyId)),
    });
  }),
});
