import type { SessionCtx } from "@reintersect/zero/helpers";
import { Notifications } from "@reintersect/background-jobs";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { teamHead } from "@reintersect/zero/helpers";
import {
  AppConversationEngagementSignalSchema,
  findLockedAccessiblePostWithTeam,
  postClientMutators,
} from "@reintersect/zero/mutations";
import { Duration, Effect, Option, Schema } from "effect";
import { schedulePostMemoryExtraction } from "#agentMemorySync";
import { engageAppConversation } from "#appStreams/engagement";
import { schedulePostSync } from "#meilisearchSync";
import { clampEventArgs } from "#mutations/server/createdAt";
import { defineServerEffectMutator } from "#zero/effect/server";

interface AfterDiscussPromotionOptions {
  ctx: SessionCtx;
  post: { readonly id: string; readonly teamId: string; readonly createdAt: number };
  appStreamId: string;
  promotedAt: number;
}

const afterDiscussPromotion = Effect.fn("post.afterDiscussPromotion.server")(function* ({
  ctx,
  post,
  appStreamId,
  promotedAt,
}: AfterDiscussPromotionOptions) {
  const analytics = yield* AnalyticsService;
  const notify = yield* Notifications;

  const session = analytics.sessionFromCtx(ctx, { circleId: post.teamId });
  const minutesSinceCreated = Duration.toMinutes(Duration.millis(promotedAt - post.createdAt));

  yield* defer(
    schedulePostSync(post.id),
    schedulePostMemoryExtraction(post.id),
    session.capture("app_conversation_promoted", {
      stream_id: appStreamId,
      conversation_id: post.id,
      via: "discuss",
      minutes_since_created: Math.floor(minutesSinceCreated),
    }),
    notify("new-circle-post", {
      payload: { excludedMemberIds: [], postId: post.id, reason: "promoted" },
      actorId: ctx.memberId,
      idempotencyKey: `promoted-${post.id}`,
    }),
  );
});

export const postPromotionServerMutators = {
  promote: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      eventId: UlidSchema,
      createdAt: Schema.Int,
      subscriberId: Cuid2Schema,
    }),
    Effect.fn("post.promote.server")(function* ({
      args: { postId, eventId: rawEventId, createdAt: rawCreatedAt, subscriberId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post: before, team } = yield* findLockedAccessiblePostWithTeam({ postId, ctx });

      const { latestActivityId } = teamHead(team);
      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs: latestActivityId === null ? undefined : decodeUlidTime(latestActivityId),
      });

      yield* postClientMutators.promote.effect({
        args: { postId, eventId, createdAt, subscriberId },
        ctx,
      });

      const after = yield* tx
        .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const promotion = Option.all({
        appStreamId: Option.fromNullable(after.appStreamId),
        promotedAt: Option.fromNullable(after.promotedAt),
      }).pipe(Option.filter(() => before.promotedAt === null));

      yield* Option.match(promotion, {
        onNone: () => Effect.void,
        onSome: ({ appStreamId, promotedAt }) =>
          afterDiscussPromotion({ ctx, post: after, appStreamId, promotedAt }),
      });
    }),
  ),
};

export const appConversationServerMutators = {
  engage: defineServerEffectMutator(
    Schema.Struct({ postId: Schema.String, signal: AppConversationEngagementSignalSchema }),
    Effect.fn("appConversation.engage.server")(function* ({ args: { postId, signal }, ctx }) {
      return yield* engageAppConversation({ postId, signal, subject: ctx });
    }),
  ),
};
