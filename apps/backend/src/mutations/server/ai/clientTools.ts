import { BackgroundJobs, resolveActivityRequest } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientToolMutators, RejectClientToolArgsSchema } from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiClientToolServerMutators = {
  rejectClientTool: defineServerEffectMutator(
    RejectClientToolArgsSchema,
    Effect.fn("ai.rejectClientTool.server")(function* ({
      args: { conversationId, messageId, toolCallId, toolName },
      ctx,
    }) {
      const tx = yield* TransactionService;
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
        resolveActivityRequest({
          subject: { kind: "agentChat", id: conversationId },
          requestIdentity: `toolCall:${messageId}:${toolCallId}`,
          actorId: ctx.memberId,
        }),
      );

      const conversation = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", conversationId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(conversation, ({ conversationType }) =>
        defer(
          analytics.sessionFromCtx(ctx).capture(
            "agent_client_tool_resolved",
            {
              conversation_id: conversationId,
              message_id: messageId,
              tool_call_id: toolCallId,
              tool_name: toolName,
              resolution: "rejected",
              agent_kind: conversationType,
              $insert_id: `agent-client-tool-${messageId}-${toolCallId}`,
            },
            { timestamp: new Date(rejected) },
          ),
        ),
      );
    }),
  ),
};
