import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { recountConversationState } from "@reintersect/database/turnState";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { insertAssistantPlaceholder } from "./persistAssistantResponse";

export interface PrepareReplyMessageOptions {
  readonly chatId: string;
  readonly memberId: string;
  readonly uiMessages: ReadonlyArray<AgentUIMessage>;
  readonly assistantMessageId?: string;
  readonly startedAt?: number;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
}

export const prepareReplyMessage = Effect.fn("ai.prepareReplyMessage")(function* (
  options: PrepareReplyMessageOptions,
) {
  const db = yield* PrismaService;

  const continued = pipe(
    Array.last(options.uiMessages),
    Option.filter((message) => message.role === "assistant"),
  );
  const reply = yield* Option.match(continued, {
    onSome: (message) =>
      Effect.succeed({
        replyMessageId: message.id,
        startedAt: message.metadata?.timing?.startedAt,
        seedMessage: message,
        seed: { messageId: message.id, parts: message.parts },
      }),
    onNone: () =>
      Effect.gen(function* () {
        const replyMessageId = options.assistantMessageId ?? createId();
        const startedAt = options.startedAt ?? (yield* Clock.currentTimeMillis);

        yield* db.$transaction(
          Effect.gen(function* () {
            yield* insertAssistantPlaceholder({
              chatId: options.chatId,
              assistantMessageId: replyMessageId,
              startedAt,
              triggeredById: options.memberId,
              modelProvider: options.modelProvider,
              modelId: options.modelId,
              reasoningEffort: options.reasoningEffort,
            });
            yield* recountConversationState(options.chatId);
          }),
        );

        return { replyMessageId, startedAt, seedMessage: undefined, seed: undefined };
      }),
  });

  yield* Effect.annotateCurrentSpan({
    "reply.message_id": reply.replyMessageId,
    "reply.continued": Option.isSome(continued),
  });

  return reply;
});
