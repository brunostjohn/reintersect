import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { persistAssistantResponse } from "./persistAssistantResponse";

const CHAT_ID = "conversation-1";
const STREAM_ID = "stream-1";
const MEMBER_ID = "member-1";

const responseMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Done.", state: "done" }],
} as AgentUIMessage;

describe("persistAssistantResponse", () => {
  it.effect("clears the matching active stream in the response transaction", () => {
    const updateMany = vi.fn(() => Effect.succeed({ count: 1 }));
    const layer = Layer.succeed(PrismaService, {
      $executeRaw: () => Effect.succeed(1),
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversation: {
        update: () => Effect.succeed({ id: CHAT_ID }),
        updateMany,
      },
      memberAgentConversationAssistantMessage: {
        upsert: () => Effect.succeed({ id: responseMessage.id }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        upsert: () => Effect.succeed({ id: "event-1" }),
      },
    } as never);

    return persistAssistantResponse({
      chatId: CHAT_ID,
      streamId: STREAM_ID,
      memberId: MEMBER_ID,
      modelProvider: ModelProvider.AnthropicClaudeCode,
      modelId: "claude",
      responseMessage,
    }).pipe(
      Effect.provide(layer),
      Effect.tap(() =>
        Effect.sync(() => {
          expect(updateMany).toHaveBeenCalledOnce();
          expect(updateMany).toHaveBeenCalledWith({
            where: { id: CHAT_ID, ongoingStreamId: STREAM_ID },
            data: {
              ongoingStreamId: null,
              generationRequestedAt: null,
              queuePausedAt: null,
              lastRespondedAt: expect.any(Date),
              lastRespondedById: MEMBER_ID,
            },
          });
        }),
      ),
    );
  });
});
