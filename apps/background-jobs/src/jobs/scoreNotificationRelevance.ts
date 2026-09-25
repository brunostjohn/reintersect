import { PrismaService } from "@reintersect/database";
import { NOTIFICATION_RELEVANCE_THRESHOLD } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Array as EffectArray, Option, Record, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  notificationRelevanceKey,
  relevanceScoringEnabled,
  scoreRecipients,
} from "#notifications/relevance";

const POST_SELECT = {
  authorId: true,
  author: { select: { member: { select: { userId: true } } } },
  team: { select: { orgId: true } },
} as const;

export const ScoreNotificationRelevance = createJob({
  id: "score-notification-relevance",
  payload: Schema.Struct({
    notificationIds: Schema.Array(Schema.String),
    postId: Schema.String,
    replyIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  }),
  concurrency: 2,
  run: Effect.fn("jobs.scoreNotificationRelevance")(function* ({
    notificationIds,
    postId,
    replyIds,
  }) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const found = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: postId }, select: POST_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found)) return;

    const { authorId, author, team } = found.value;

    if (author.member === null) return;
    const enabled = yield* relevanceScoringEnabled(team.orgId);

    if (!enabled) return;

    const notifications = yield* db.notification.findMany({
      where: { id: { in: [...notificationIds] } },
      select: { id: true, memberId: true, notificationType: true },
    });

    if (!EffectArray.isNonEmptyReadonlyArray(notifications)) return;

    const byMember = EffectArray.groupBy(notifications, ({ memberId }) => memberId);
    const recipients = Record.keys(byMember);
    const scores = yield* scoreRecipients({ postId, recipients, replyIds });

    yield* Effect.forEach(
      scores,
      ({ memberId, relevance }) =>
        db.notification.updateMany({
          where: { id: { in: byMember[memberId].map(({ id }) => id) } },
          data: { relevance },
        }),
      { concurrency: 4, discard: true },
    );
    yield* analytics.capture({
      event: "notification_relevance_scored",
      subject: { memberId: authorId, orgId: team.orgId, userId: author.member.userId },
      properties: {
        notification_type: EffectArray.headNonEmpty(notifications).notificationType,
        post_id: postId,
        reply_count: replyIds.length,
        recipient_count: recipients.length,
        scored_count: scores.length,
        relevant_count: EffectArray.filter(
          scores,
          ({ relevance }) => relevance >= NOTIFICATION_RELEVANCE_THRESHOLD,
        ).length,
        $insert_id: `notification_relevance_scored:${notificationRelevanceKey({ notificationIds, postId, replyIds })}`,
      },
    });
  }),
});
