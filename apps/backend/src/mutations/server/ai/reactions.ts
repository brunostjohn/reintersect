import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  AddMessageReactionArgsSchema,
  aiReactionClientMutators,
} from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiReactionServerMutators = {
  addMessageReaction: defineServerEffectMutator(
    AddMessageReactionArgsSchema,
    Effect.fn("ai.addMessageReaction.server")(function* ({
      args: { conversationId, messageId, emoji, id, createdAt: rawCreatedAt },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      yield* aiReactionClientMutators.addMessageReaction.effect({
        args: { conversationId, messageId, emoji, id, createdAt },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_reaction_added", {
          conversation_id: conversationId,
          emoji,
          emoji_kind: kind,
        }),
      );
    }),
  ),
};
