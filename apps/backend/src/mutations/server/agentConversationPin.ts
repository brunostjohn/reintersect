import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  AgentConversationPinArgsSchema,
  activeAgentConversationPins,
  agentConversationPinClientMutators,
  MovePinnedAgentConversationArgsSchema,
  PinAgentConversationArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const pinnedConversationIds = (ctx: SessionCtx) =>
  Effect.flatMap(TransactionService, (tx) => tx.run(activeAgentConversationPins(ctx))).pipe(
    Effect.map(Array.map(({ conversationId }) => conversationId)),
  );

export const agentConversationPinServerMutators = {
  pin: defineServerEffectMutator(
    PinAgentConversationArgsSchema,
    Effect.fn("agentConversationPin.pin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedConversationIds(ctx);
      yield* agentConversationPinClientMutators.pin.effect({ args, ctx });
      const after = yield* pinnedConversationIds(ctx);

      if (
        Array.contains(before, args.conversationId) ||
        !Array.contains(after, args.conversationId)
      )
        return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("agent_conversation_pinned", {
          conversation_id: args.conversationId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  unpin: defineServerEffectMutator(
    AgentConversationPinArgsSchema,
    Effect.fn("agentConversationPin.unpin.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedConversationIds(ctx);
      yield* agentConversationPinClientMutators.unpin.effect({ args, ctx });
      const after = yield* pinnedConversationIds(ctx);

      if (
        !Array.contains(before, args.conversationId) ||
        Array.contains(after, args.conversationId)
      )
        return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("agent_conversation_unpinned", {
          conversation_id: args.conversationId,
          pin_count: after.length,
        }),
      );
    }),
  ),
  move: defineServerEffectMutator(
    MovePinnedAgentConversationArgsSchema,
    Effect.fn("agentConversationPin.move.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const before = yield* pinnedConversationIds(ctx);
      yield* agentConversationPinClientMutators.move.effect({ args, ctx });

      if (!Array.contains(before, args.conversationId)) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("agent_conversation_pin_moved", {
          conversation_id: args.conversationId,
          method: args.method,
        }),
      );
    }),
  ),
};
