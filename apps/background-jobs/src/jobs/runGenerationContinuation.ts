import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { Effect, Option } from "effect";
import { consumeAgentTaskContinuations } from "#exports/services/agentTaskContinuations";

export interface SkipContinuationOptions {
  readonly chatId: string;
  readonly streamId: string;
  readonly taskIds: ReadonlyArray<string>;
  readonly requestedAt: Date | undefined;
  readonly requestedById: string;
}

export const continuationHasNewContext = Effect.fn("jobs.runGeneration.continuationHasNewContext")(
  function* (chatId: string) {
    const db = yield* PrismaService;

    const newest = yield* db.memberAgentConversationEvent.findFirst({
      where: {
        conversationId: chatId,
        OR: [
          { assistantMessageId: { not: null } },
          { userMessageId: { not: null } },
          { systemEvent: { kind: { notIn: [COMPACTION_SYSTEM_EVENT_KIND] } } },
        ],
      },
      orderBy: { sortPath: "desc" },
      select: { assistantMessageId: true },
    });

    return newest === null || newest.assistantMessageId === null;
  },
);

export const skipContinuation = Effect.fn("jobs.runGeneration.skipContinuation")(function* ({
  chatId,
  streamId,
  taskIds,
  requestedAt,
  requestedById,
}: SkipContinuationOptions) {
  yield* consumeAgentTaskContinuations({ taskIds, claimId: streamId });
  yield* Option.match(Option.fromNullable(requestedAt), {
    onNone: () => Effect.void,
    onSome: (generationRequestedAt) =>
      updateConversationState({
        conversationId: chatId,
        where: {
          ongoingStreamId: null,
          generationRequestedAt,
          generationRequestedById: requestedById,
        },
        data: { generationRequestedAt: null, generationRequestedById: null },
      }).pipe(Effect.asVoid),
  });
  yield* Effect.annotateCurrentSpan({ "chat.continuation_skipped": true });
  yield* Effect.logInfo("Skipped a task continuation without new conversation context", {
    chatId,
    streamId,
    taskIds,
  });
});
