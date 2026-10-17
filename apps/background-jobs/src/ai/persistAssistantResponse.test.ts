import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { TranscriptSealFailure } from "#ai/transcript/index";
import { persistAssistantResponse, persistAssistantSegment } from "./persistAssistantResponse";

const CHAT_ID = "conversation-1";
const STREAM_ID = "stream-1";
const MEMBER_ID = "member-1";

const responseMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Done.", state: "done" }],
} as AgentUIMessage;

const sealFailure = new TranscriptSealFailure({
  messageId: responseMessage.id,
  reason: "PrismaConnectionError",
});

const writerWith = (seal: () => Effect.Effect<void, TranscriptSealFailure>) => ({
  step: () => Effect.void,
  seal: vi.fn(seal),
  reopen: () => Effect.void,
});

const bookkeepingFixture = () => {
  const transaction = vi.fn(<A, E, R>(effect: Effect.Effect<A, E, R>) => effect);
  const updateMany = vi.fn(() => Effect.succeed({ count: 1 }));
  const parentUpdate = vi.fn(() => Effect.succeed({ id: CHAT_ID }));
  const upsert = vi.fn(() => Effect.succeed({ id: "assistant-2" }));
  const segmentCreateMany = vi.fn(() => Effect.succeed({ count: 2 }));
  const layer = Layer.succeed(PrismaService, {
    $executeRaw: () => Effect.succeed(1),
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    $transaction: transaction,
    memberAgentConversation: { update: parentUpdate },
    memberAgentConversationState: { updateMany },
    memberAgentConversationAssistantMessage: { upsert },
    memberAgentConversationAssistantSegment: { createMany: segmentCreateMany },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(null),
      upsert: () => Effect.succeed({ id: "event-1", sortPath: "event-1" }),
      createMany: () => Effect.succeed({ count: 2 }),
    },
  } as never);

  return { transaction, updateMany, parentUpdate, upsert, segmentCreateMany, layer };
};

const responseOptions = {
  chatId: CHAT_ID,
  streamId: STREAM_ID,
  memberId: MEMBER_ID,
  responseMessage,
};

const segmentOptions = {
  chatId: CHAT_ID,
  segmentMessage: responseMessage,
  boundaryNow: 1000,
  nextSegment: { id: "assistant-2", startedAt: 1000, triggeredById: MEMBER_ID },
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelId: "claude",
};

describe("persistAssistantResponse", () => {
  it.effect(
    "seals the reply with its trace id before the transaction that clears the stream",
    () => {
      const fixture = bookkeepingFixture();
      const writer = writerWith(() => Effect.void);

      return persistAssistantResponse({ ...responseOptions, writer }).pipe(
        Effect.provide(fixture.layer),
        Effect.tap(() =>
          Effect.sync(() => {
            expect(writer.seal).toHaveBeenCalledOnce();
            expect(writer.seal).toHaveBeenCalledWith({
              ...responseMessage,
              metadata: { traceId: STREAM_ID },
            });
            expect(writer.seal.mock.invocationCallOrder[0]).toBeLessThan(
              fixture.transaction.mock.invocationCallOrder[0] ?? 0,
            );
            expect(fixture.transaction).toHaveBeenCalledWith(expect.anything(), {
              timeout: 15_000,
            });
            expect(fixture.upsert).not.toHaveBeenCalled();
            expect(fixture.updateMany).toHaveBeenCalledTimes(2);
            expect(fixture.updateMany).toHaveBeenCalledWith({
              where: { id: CHAT_ID },
              data: { hasError: false },
            });
            expect(fixture.updateMany).toHaveBeenCalledWith({
              where: { ongoingStreamId: STREAM_ID, id: CHAT_ID },
              data: { ongoingStreamId: null, generationRequestedAt: null, queuePausedAt: null },
            });
            expect(fixture.parentUpdate).toHaveBeenCalledOnce();
            expect(fixture.parentUpdate).toHaveBeenCalledWith({
              select: { id: true },
              where: { id: CHAT_ID },
              data: {
                lastMessageAt: expect.any(Date),
                lastRespondedAt: expect.any(Date),
                lastRespondedById: MEMBER_ID,
              },
            });
          }),
        ),
      );
    },
  );

  it.effect("keeps the stream claimed when the reply cannot be sealed", () => {
    const fixture = bookkeepingFixture();
    const writer = writerWith(() => Effect.fail(sealFailure));

    return persistAssistantResponse({ ...responseOptions, writer }).pipe(
      Effect.flip,
      Effect.provide(fixture.layer),
      Effect.tap((failure) =>
        Effect.sync(() => {
          expect(failure).toStrictEqual(sealFailure);
          expect(fixture.transaction).not.toHaveBeenCalled();
          expect(fixture.updateMany).not.toHaveBeenCalled();
          expect(fixture.parentUpdate).not.toHaveBeenCalled();
        }),
      ),
    );
  });

  it.effect("writes only lastMessageAt on the parent when a newer stream holds the turn", () => {
    const fixture = bookkeepingFixture();
    const writer = writerWith(() => Effect.void);

    fixture.updateMany.mockImplementation(() => Effect.succeed({ count: 0 }));

    return persistAssistantResponse({ ...responseOptions, writer }).pipe(
      Effect.provide(fixture.layer),
      Effect.tap(() =>
        Effect.sync(() => {
          expect(fixture.parentUpdate).toHaveBeenCalledOnce();
          expect(fixture.parentUpdate).toHaveBeenCalledWith({
            select: { id: true },
            where: { id: CHAT_ID },
            data: { lastMessageAt: expect.any(Date) },
          });
        }),
      ),
    );
  });
});

describe("persistAssistantSegment", () => {
  it.effect("seals the segment before the transaction that opens the next one", () => {
    const fixture = bookkeepingFixture();
    const writer = writerWith(() => Effect.void);

    return persistAssistantSegment({ ...segmentOptions, writer }).pipe(
      Effect.provide(fixture.layer),
      Effect.tap((settled) =>
        Effect.sync(() => {
          expect(settled).toStrictEqual(responseMessage);
          expect(writer.seal).toHaveBeenCalledOnce();
          expect(writer.seal).toHaveBeenCalledWith(responseMessage);
          expect(writer.seal.mock.invocationCallOrder[0]).toBeLessThan(
            fixture.transaction.mock.invocationCallOrder[0] ?? 0,
          );
          expect(fixture.transaction).toHaveBeenCalledWith(expect.anything(), { timeout: 15_000 });
          expect(fixture.upsert).toHaveBeenCalledOnce();
          expect(fixture.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { id: "assistant-2", conversationId: CHAT_ID },
              create: expect.objectContaining({
                id: "assistant-2",
                message: {
                  id: "assistant-2",
                  role: "assistant",
                  metadata: { timing: { startedAt: 1000, steps: [] } },
                  parts: [],
                },
                persistedSteps: 0,
                persistedParts: 0,
                schemaVersion: 2,
              }),
              update: {},
            }),
          );
          expect(fixture.segmentCreateMany).toHaveBeenCalledWith(
            expect.objectContaining({ skipDuplicates: true }),
          );
          expect(fixture.parentUpdate).not.toHaveBeenCalled();
        }),
      ),
    );
  });

  it.effect("opens no next segment when the current one cannot be sealed", () => {
    const fixture = bookkeepingFixture();
    const writer = writerWith(() => Effect.fail(sealFailure));

    return persistAssistantSegment({ ...segmentOptions, writer }).pipe(
      Effect.flip,
      Effect.provide(fixture.layer),
      Effect.tap((failure) =>
        Effect.sync(() => {
          expect(failure).toStrictEqual(sealFailure);
          expect(fixture.transaction).not.toHaveBeenCalled();
          expect(fixture.upsert).not.toHaveBeenCalled();
        }),
      ),
    );
  });
});
