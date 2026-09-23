import { BackgroundJobs, Notifications } from "@reintersect/background-jobs";
import { Cuid2Schema, NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { aiShareClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { scheduleConversationAssetsSync } from "#meilisearchSync";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiShareServerMutators = {
  addMemberShare: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      memberId: Schema.String,
    }),
    Effect.fn("ai.addMemberShare.server")(function* ({
      args: { id, conversationId, memberId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;
      const schedule = yield* BackgroundJobs;

      yield* aiShareClientMutators.addMemberShare.effect({
        args: { id, conversationId, memberId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        notify("agent-conversation-shared", {
          payload: { conversationId, memberId },
          actorId: ctx.memberId,
          idempotencyKey: id,
        }),
        schedule("revoke-personal-command-environments", {
          payload: { conversationId },
          idempotencyKey: `member-share-${id}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        }),
        session.capture("agent_conversation_shared", {
          conversation_id: conversationId,
          target_member_id: memberId,
        }),
        scheduleConversationAssetsSync(conversationId),
      );
    }),
  ),
  addCircleShare: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      teamId: Schema.String,
    }),
    Effect.fn("ai.addCircleShare.server")(function* ({
      args: { id, conversationId, teamId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;

      yield* aiShareClientMutators.addCircleShare.effect({
        args: { id, conversationId, teamId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        schedule("revoke-personal-command-environments", {
          payload: { conversationId },
          idempotencyKey: `circle-share-${id}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        }),
        session.capture("agent_conversation_shared_with_circle", {
          conversation_id: conversationId,
          target_circle_id: teamId,
        }),
        scheduleConversationAssetsSync(conversationId),
      );
    }),
  ),
  removeMemberShare: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      memberId: Schema.String,
    }),
    Effect.fn("ai.removeMemberShare.server")(function* ({
      args: { conversationId, memberId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;

      yield* aiShareClientMutators.removeMemberShare.effect({
        args: { conversationId, memberId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        schedule("remove-notifications", {
          payload: {
            deleteKey: NotificationKeys.agentConversationShare(conversationId, memberId),
          },
          idempotencyKey: `${conversationId}-${memberId}`,
        }),
        session.capture("agent_conversation_unshared", {
          conversation_id: conversationId,
          target_member_id: memberId,
        }),
        scheduleConversationAssetsSync(conversationId),
      );
    }),
  ),
  removeCircleShare: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      teamId: Schema.String,
    }),
    Effect.fn("ai.removeCircleShare.server")(function* ({ args: { conversationId, teamId }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* aiShareClientMutators.removeCircleShare.effect({
        args: { conversationId, teamId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("agent_conversation_unshared_from_circle", {
          conversation_id: conversationId,
          target_circle_id: teamId,
        }),
        scheduleConversationAssetsSync(conversationId),
      );
    }),
  ),
  leaveSharedConversation: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
    }),
    Effect.fn("ai.leaveSharedConversation.server")(function* ({ args: { conversationId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;

      yield* aiShareClientMutators.leaveSharedConversation.effect({
        args: { conversationId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        schedule("remove-notifications", {
          payload: {
            deleteKey: NotificationKeys.agentConversationShare(conversationId, ctx.memberId),
          },
          idempotencyKey: `${conversationId}-${ctx.memberId}`,
        }),
        session.capture("agent_conversation_left", {
          conversation_id: conversationId,
        }),
        scheduleConversationAssetsSync(conversationId),
      );
    }),
  ),
};
