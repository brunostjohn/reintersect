import { BackgroundJobs } from "@reintersect/background-jobs";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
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
      const analytics = yield* AnalyticsService;

      const rejected = yield* aiClientToolMutators.rejectClientTool.effect({
        args: { conversationId, messageId, toolCallId, toolName },
        ctx,
      });

      yield* defer(
        schedule("remove-notifications", {
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
          idempotencyKey: conversationId,
        }),
      );

      if (rejected === undefined) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture(
          "agent_client_tool_resolved",
          {
            conversation_id: conversationId,
            message_id: messageId,
            tool_call_id: toolCallId,
            tool_name: toolName,
            resolution: "rejected",
            $insert_id: `agent-client-tool-${messageId}-${toolCallId}`,
          },
          { timestamp: new Date(rejected) },
        ),
      );
    }),
  ),
};
