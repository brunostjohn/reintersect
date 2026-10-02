import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { AgentTurnResult } from "@reintersect/effect/services";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { setAiTraceOutput } from "@reintersect/effect/services";
import { Effect, Ref } from "effect";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { assistantResponseSummary } from "./assistantResponseSummary";
import { persistAssistantResponse } from "./persistAssistantResponse";
import { turnResultOf } from "./turnResult";

export interface FinalizeAssistantResponseOptions {
  readonly responseMessage: AgentUIMessage;
  readonly chatId: string;
  readonly streamId: string;
  readonly memberId: string;
  readonly purpose: AgentConversationPurpose;
  readonly turnResult: Ref.Ref<AgentTurnResult>;
  readonly writer: TranscriptWriter;
}

export const finalizeAssistantResponse = Effect.fnUntraced(function* ({
  responseMessage,
  chatId,
  streamId,
  memberId,
  purpose,
  turnResult,
  writer,
}: FinalizeAssistantResponseOptions) {
  const agentReferences = yield* AgentReferenceScheduler;
  const callDoIts = yield* CallDoItScheduling;

  const summary = assistantResponseSummary(responseMessage);

  yield* setAiTraceOutput(summary.output, { error: summary.error }).pipe(
    Effect.zipRight(Ref.set(turnResult, turnResultOf(responseMessage))),
    Effect.zipRight(
      persistAssistantResponse({ chatId, streamId, memberId, responseMessage, writer }),
    ),
    Effect.tapError((error) =>
      Effect.logError("Failed to persist the agent response message", error),
    ),
    Effect.tap(() =>
      agentReferences
        .scheduleBinding({ conversationId: chatId, assistantMessageId: responseMessage.id })
        .pipe(
          Effect.catchTags({
            AddJobError: ({ jobId }) =>
              Effect.logWarning("Could not queue agent reference binding", { jobId }),
            GetQueueError: ({ jobId }) =>
              Effect.logWarning("Could not find the agent reference queue", { jobId }),
          }),
        ),
    ),
    Effect.tap(() =>
      callDoIts
        .scheduleRelay({ conversationId: chatId, assistantMessageId: responseMessage.id })
        .pipe(
          Effect.catchTags({
            AddJobError: ({ jobId }) =>
              Effect.logWarning("Could not queue the call Do it relay", { jobId }),
            GetQueueError: ({ jobId }) =>
              Effect.logWarning("Could not find the call Do it relay queue", { jobId }),
          }),
          Effect.when(() => purpose === "execute"),
        ),
    ),
  );
});
