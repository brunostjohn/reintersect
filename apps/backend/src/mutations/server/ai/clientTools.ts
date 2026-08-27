import { BackgroundJobs } from "@reintersect/background-jobs";
import { NotificationKeys } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { aiClientToolMutators, RejectClientToolArgsSchema } from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiClientToolServerMutators = {
  rejectClientTool: defineServerEffectMutator(
    RejectClientToolArgsSchema,
    Effect.fn("ai.rejectClientTool.server")(function* ({
      args: { conversationId, messageId, toolCallId, toolName },
      ctx,
    }) {
      const schedule = yield* BackgroundJobs;

      yield* aiClientToolMutators.rejectClientTool.effect({
        args: { conversationId, messageId, toolCallId, toolName },
        ctx,
      });

      yield* defer(
        schedule("remove-notifications", {
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
          idempotencyKey: conversationId,
        }),
      );
    }),
  ),
};
