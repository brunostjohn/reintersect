import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option, Ref } from "effect";
import { settleStreamingParts } from "./settleStreamingParts";
import { withTraceId } from "./traceMetadata";

const ASSISTANT_CHECKPOINT_INTERVAL = Duration.seconds(15);

export interface MakeAssistantCheckpointsOptions {
  chatId: string;
  streamId: string;
}

export interface AssistantCheckpoints {
  readonly onStep: (message: AgentUIMessage) => Effect.Effect<void, never, PrismaService>;
  readonly flush: Effect.Effect<void>;
}

export const makeAssistantCheckpoints = Effect.fn("ai.makeAssistantCheckpoints")(function* ({
  chatId,
  streamId,
}: MakeAssistantCheckpointsOptions) {
  const lastWriteAt = yield* Ref.make(Option.none<number>());
  const inFlight = yield* Effect.makeSemaphore(1);

  const writeCheckpoint = Effect.fn("ai.checkpointAssistantMessage")(function* (
    message: AgentUIMessage,
  ) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const due = Option.match(yield* Ref.get(lastWriteAt), {
      onNone: () => true,
      onSome: (last) => now - last >= Duration.toMillis(ASSISTANT_CHECKPOINT_INTERVAL),
    });

    if (!due) return;

    yield* Ref.set(lastWriteAt, Option.some(now));
    yield* Effect.annotateCurrentSpan({ "chat.id": chatId, "chat.message_id": message.id });
    yield* db.memberAgentConversationAssistantMessage.update({
      select: { id: true },
      where: { id: message.id, conversationId: chatId },
      data: { message: withTraceId(settleStreamingParts(message), streamId) },
    });
  });

  const checkpoints: AssistantCheckpoints = {
    onStep: (message) =>
      writeCheckpoint(message).pipe(
        inFlight.withPermitsIfAvailable(1),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Assistant checkpoint write failed", cause).pipe(
            Effect.annotateLogs({ chatId, messageId: message.id }),
          ),
        ),
        Effect.forkDaemon,
        Effect.asVoid,
      ),
    flush: inFlight.withPermits(1)(Effect.void),
  };

  return checkpoints;
});
