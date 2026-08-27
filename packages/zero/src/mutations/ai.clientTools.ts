import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { writableAgentConversationById } from "#helpers/index";
import { isGenerationActive } from "#mutations/ai";
import { rejectedClientToolMessage } from "#mutations/ai/messageParts";
import { RejectClientToolArgsSchema } from "#mutations/ai/schemas";

export const aiClientToolMutators = {
  rejectClientTool: defineEffectMutator(
    RejectClientToolArgsSchema,
    Effect.fn("ai.rejectClientTool.client")(function* ({
      args: { conversationId, messageId, toolCallId, toolName },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (isGenerationActive(conversation, now)) return;

      const message = yield* tx
        .run(
          builder.memberAgentConversationAssistantMessage
            .where("id", "=", messageId)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const rejected = message.pipe(
        Option.flatMap((row) => rejectedClientToolMessage(row.message, { toolCallId, toolName })),
      );

      yield* Effect.transposeMapOption(rejected, (resolved) =>
        tx.mutate.memberAgentConversationAssistantMessage.update({
          id: messageId,
          message: resolved,
        }),
      );
    }),
  ),
};
