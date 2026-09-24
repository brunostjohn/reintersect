import { BackgroundJobs } from "@reintersect/background-jobs";
import { Cuid2Schema, ModelProviderSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { invalidateAvailableModels } from "#availableModelsCache";
import {
  scheduleAgentConversationMessagesSync,
  scheduleConversationAssetsSync,
} from "#meilisearchSync";
import { cancelConversationGeneration } from "#services/generationCancellation";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiConversationServerMutators = {
  disconnectProvider: defineServerEffectMutator(
    Schema.Struct({
      provider: ModelProviderSchema,
    }),
    Effect.fn("ai.disconnectProvider.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      yield* aiClientMutators.disconnectProvider.effect({ args, ctx });

      yield* defer(
        invalidateAvailableModels(ctx.userId),
        session.capture("model_provider_disconnected", { model_provider: args.provider }),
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

  deleteConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.deleteConversation.server")(function* ({ args, ctx }) {
      const schedule = yield* BackgroundJobs;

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
      );
    }),
  ),
};
