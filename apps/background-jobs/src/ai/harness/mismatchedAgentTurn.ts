import type { ConversationType } from "@reintersect/database";
import type { CreateAgentOptions } from "#ai/runAgent";
import type { AgentUIMessage } from "#exports/ai/index";
import { Effect } from "effect";
import { prepareReplyMessage } from "#ai/replyMessage";
import { streamHarnessReply } from "./harnessReplyStream";
import { internalCard, writeFailedTurnCard } from "./harnessTurnFailure";

export interface MismatchedAgentTurnOptions
  extends Pick<
    CreateAgentOptions,
    | "chatId"
    | "streamId"
    | "memberId"
    | "modelProvider"
    | "modelId"
    | "reasoningEffortToUse"
    | "purpose"
    | "uiMessages"
    | "assistantMessageId"
    | "startedAt"
    | "turnResult"
    | "streamEnd"
  > {
  readonly conversationType: ConversationType;
  readonly queuedConversationType: ConversationType;
}

export const finishMismatchedAgentTurn = Effect.fn("ai.harness.finishMismatchedAgentTurn")(
  function* (options: MismatchedAgentTurnOptions) {
    const { chatId, memberId, modelId, modelProvider } = options;
    const uiMessages = options.uiMessages as AgentUIMessage[];

    yield* Effect.logError("Refused a turn queued for a different agent than the conversation's", {
      conversationId: chatId,
      conversationType: options.conversationType,
      queuedConversationType: options.queuedConversationType,
    });

    const reply = yield* prepareReplyMessage({
      chatId,
      memberId,
      uiMessages,
      assistantMessageId: options.assistantMessageId,
      startedAt: options.startedAt,
      modelProvider,
      modelId,
      reasoningEffort: options.reasoningEffortToUse,
    });

    yield* streamHarnessReply({
      agent: options.conversationType,
      chatId,
      streamId: options.streamId,
      memberId,
      purpose: options.purpose,
      uiMessages,
      reply,
      turnResult: options.turnResult,
      streamEnd: options.streamEnd,
      execute: ({ writer }) =>
        writeFailedTurnCard(
          writer,
          internalCard({ agent: options.conversationType, reason: "wrong-agent" }),
        ),
    });
  },
  Effect.scoped,
);
