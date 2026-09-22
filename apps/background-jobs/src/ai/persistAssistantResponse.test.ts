import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { persistAssistantResponse, persistAssistantSegment } from "./persistAssistantResponse";

const CHAT_ID = "conversation-1";
const STREAM_ID = "stream-1";
const MEMBER_ID = "member-1";

const responseMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Done.", state: "done" }],
} as AgentUIMessage;

describe("persistAssistantResponse", () => {
  it.effect("writes the reply before the bookkeeping transaction that clears the stream", () => {
    const updateMany = vi.fn(() => Effect.succeed({ count: 1 }));
    const transaction = vi.fn(<A, E, R>(effect: Effect.Effect<A, E, R>) => effect);
    const upsert = vi.fn(() => Effect.succeed({ id: responseMessage.id }));
    const layer = Layer.succeed(PrismaService, {
      $executeRaw: () => Effect.succeed(1),
      $transaction: transaction,
      memberAgentConversation: {
        update: () => Effect.succeed({ id: CHAT_ID }),
        updateMany,
      },
      memberAgentConversationAssistantMessage: {
        upsert,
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
          expect(transaction).toHaveBeenCalledWith(expect.anything(), { timeout: 15_000 });
          expect(upsert).toHaveBeenCalledOnce();
          expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ select: { id: true } }));
          expect(upsert.mock.invocationCallOrder[0]).toBeLessThan(
            transaction.mock.invocationCallOrder[0] ?? 0,
          );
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

  it.effect("writes the segment before its bounded bookkeeping transaction", () => {
    const transaction = vi.fn(<A, E, R>(effect: Effect.Effect<A, E, R>) => effect);
    const upsert = vi.fn(() => Effect.succeed({ id: responseMessage.id }));
    const layer = Layer.succeed(PrismaService, {
      $executeRaw: () => Effect.succeed(1),
      $transaction: transaction,
      memberAgentConversation: { update: () => Effect.succeed({ id: CHAT_ID }) },
      memberAgentConversationAssistantMessage: { upsert },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        upsert: () => Effect.succeed({ id: "event-1" }),
      },
    } as never);

    return persistAssistantSegment({
      chatId: CHAT_ID,
      segmentMessage: responseMessage,
      boundaryNow: 1000,
      nextSegment: { id: "assistant-2", startedAt: 1000, triggeredById: MEMBER_ID },
      memberId: MEMBER_ID,
      modelProvider: ModelProvider.AnthropicClaudeCode,
      modelId: "claude",
    }).pipe(
      Effect.provide(layer),
      Effect.tap(() =>
        Effect.sync(() => {
          expect(transaction).toHaveBeenCalledWith(expect.anything(), { timeout: 15_000 });
          expect(upsert).toHaveBeenCalledTimes(2);
          expect(upsert.mock.invocationCallOrder[0]).toBeLessThan(
            transaction.mock.invocationCallOrder[0] ?? 0,
          );
          expect(upsert.mock.invocationCallOrder[1]).toBeGreaterThan(
            transaction.mock.invocationCallOrder[0] ?? 0,
          );

          expect(upsert).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ select: { id: true } }),
          );
          expect(upsert).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ select: { id: true } }),
          );
        }),
      ),
    );
  });
});
