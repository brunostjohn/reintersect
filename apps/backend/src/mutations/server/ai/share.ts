import { createId } from "@paralleldrive/cuid2";
import {
  BackgroundJobs,
  loseAgentChatAccess,
  loseCircleAgentChatAccess,
  Notifications,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiShareClientMutators } from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleSourceMemoryNarrowing } from "#agentMemorySync";
import { publishStoryAccessChange } from "#collab/auth/publish";
import {
  scheduleAgentConversationMessagesSync,
  scheduleConversationAssetsSync,
} from "#meilisearchSync";
import { deferBriefRefilter } from "#mutations/server/stories/briefRefilter";
import { deferStoryRegate } from "#mutations/server/stories/regate";
import { defineServerEffectMutator } from "#zero/effect/server";

const seedSharedParticipant = Effect.fn("ai.seedSharedParticipant")(function* (options: {
  conversationId: string;
  memberId: string;
}) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const existing = yield* tx
    .run(
      builder.memberAgentConversationParticipant
        .where("conversationId", "=", options.conversationId)
        .where("memberId", "=", options.memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) return;

  yield* tx.mutate.memberAgentConversationParticipant.insert({
    id: createId(),
    memberId: options.memberId,
    conversationId: options.conversationId,
    lastParticipatedAt: now,
    sharedAt: now,
    createdAt: now,
    updatedAt: now,
  });
});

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
      yield* seedSharedParticipant({ conversationId, memberId });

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
        scheduleAgentConversationMessagesSync(conversationId),
      );
      yield* defer(
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: conversationId }),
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
        scheduleAgentConversationMessagesSync(conversationId),
      );
      yield* defer(
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: conversationId }),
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
        scheduleAgentConversationMessagesSync(conversationId),
        scheduleSourceMemoryNarrowing({
          organizationId: ctx.orgId,
          source: "agentChat",
          id: conversationId,
        }),
      );
      yield* defer(
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: conversationId }),
      );
      yield* defer(loseAgentChatAccess({ conversationId, memberId }));
      yield* deferStoryRegate({
        organizationId: ctx.orgId,
        scope: { _tag: "agentChat", agentConversationId: conversationId },
      });
      yield* deferBriefRefilter({ organizationId: ctx.orgId, memberId });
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
        scheduleAgentConversationMessagesSync(conversationId),
        scheduleSourceMemoryNarrowing({
          organizationId: ctx.orgId,
          source: "agentChat",
          id: conversationId,
        }),
      );
      yield* defer(
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: conversationId }),
      );
      yield* defer(loseCircleAgentChatAccess({ conversationId, teamId }));
      yield* deferStoryRegate({
        organizationId: ctx.orgId,
        scope: { _tag: "agentChat", agentConversationId: conversationId },
      });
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
        scheduleAgentConversationMessagesSync(conversationId),
        scheduleSourceMemoryNarrowing({
          organizationId: ctx.orgId,
          source: "agentChat",
          id: conversationId,
        }),
      );
      yield* defer(
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: conversationId }),
      );
      yield* defer(loseAgentChatAccess({ conversationId, memberId: ctx.memberId }));
      yield* deferStoryRegate({
        organizationId: ctx.orgId,
        scope: { _tag: "agentChat", agentConversationId: conversationId },
      });
      yield* deferBriefRefilter({ organizationId: ctx.orgId, memberId: ctx.memberId });
    }),
  ),
};
