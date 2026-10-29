import { BackgroundJobs, invalidatePublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { refreshAvailableModels } from "#availableModelsCache";
import { publishStoryAccessChange } from "#collab/auth/publish";
import {
  scheduleAgentConversationMessagesSync,
  scheduleConversationAssetsSync,
} from "#meilisearchSync";
import { agentChatEvidenceRefs, deferEvidencePurge } from "#mutations/server/stories/evidencePurge";
import { cancelConversationGeneration } from "#services/generationCancellation";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiConversationServerMutators = {
  disconnectProvider: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.disconnectProvider.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const { provider } = yield* tx
        .run(
          builder.thirdPartyModelAuth
            .where("id", "=", args.id)
            .where("userId", "=", ctx.userId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* aiClientMutators.disconnectProvider.effect({ args, ctx });

      const remaining = yield* tx.run(
        builder.thirdPartyModelAuth
          .where("userId", "=", ctx.userId)
          .where("provider", "=", provider),
      );

      yield* defer(
        refreshAvailableModels(ctx.userId),
        session.capture("model_provider_disconnected", {
          model_provider: provider,
          remaining_accounts: remaining.length,
        }),
      );
    }),
  ),

  conversationTitle: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
    }),
    Effect.fn("ai.conversationTitle.server")(function* ({ args: { id, title }, ctx }) {
      yield* aiClientMutators.conversationTitle.effect({ args: { id, title }, ctx });

      yield* defer(scheduleAgentConversationMessagesSync(id));
    }),
  ),

  archiveConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.archiveConversation.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* aiClientMutators.archiveConversation.effect({ args, ctx });

      yield* defer(session.capture("agent_conversation_archived", { conversation_id: args.id }));
    }),
  ),

  unarchiveConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.unarchiveConversation.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* aiClientMutators.unarchiveConversation.effect({ args, ctx });

      yield* defer(session.capture("agent_conversation_unarchived", { conversation_id: args.id }));
    }),
  ),

  deleteConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.deleteConversation.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;

      const chatLinks = yield* tx.run(
        builder.publicLink.where("agentConversationId", "=", args.id),
      );
      const storyRefs = yield* agentChatEvidenceRefs(args.id);

      yield* aiClientMutators.deleteConversation.effect({ args, ctx });

      yield* defer(cancelConversationGeneration(args.id));

      yield* defer(
        schedule("teardown-coding-sandbox", {
          payload: { conversationId: args.id },
          idempotencyKey: `teardown-${args.id}`,
          attempts: 5,
          backoff: { type: "exponential", delay: 2000 },
        }),
        scheduleConversationAssetsSync(args.id),
        scheduleAgentConversationMessagesSync(args.id),
        invalidatePublicLinks({ links: chatLinks }),
      );
      yield* defer(publishStoryAccessChange({ _tag: "agentChat", agentConversationId: args.id }));
      yield* deferEvidencePurge({ organizationId: ctx.orgId, refs: storyRefs });
    }),
  ),
};
