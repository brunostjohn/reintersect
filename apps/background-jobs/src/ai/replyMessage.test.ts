import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer, TestClock } from "effect";
import { vi } from "vitest";
import { prepareReplyMessage } from "./replyMessage";

const userMessage = {
  id: "user-1",
  role: "user",
  parts: [{ type: "text", text: "Publish the report." }],
} as AgentUIMessage;

const assistantMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Which format?", state: "done" }],
} as AgentUIMessage;

const fixture = () => {
  const upsert = vi.fn(() => Effect.succeed({ id: "reply" }));
  const executeRaw = vi.fn(() => Effect.succeed(1));
  const layer = Layer.succeed(PrismaService, {
    $executeRaw: executeRaw,
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    memberAgentConversationAssistantMessage: { upsert },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(null),
      upsert: () => Effect.succeed({ id: "event-1" }),
    },
  } as never);

  return { upsert, executeRaw, layer };
};

const turn = {
  chatId: "conversation-1",
  memberId: "member-1",
  modelProvider: ModelProvider.OpenAICodex,
  modelId: "gpt-5",
};

describe("prepareReplyMessage", () => {
  it.effect(
    "continues the trailing assistant message under its own id without a placeholder",
    () => {
      const test = fixture();

      return Effect.gen(function* () {
        const reply = yield* prepareReplyMessage({
          ...turn,
          uiMessages: [userMessage, assistantMessage],
          assistantMessageId: "payload-id",
        });

        expect(reply).toEqual({
          replyMessageId: "assistant-1",
          startedAt: undefined,
          seedMessage: assistantMessage,
        });
        expect(test.upsert).not.toHaveBeenCalled();
        expect(test.executeRaw).not.toHaveBeenCalled();
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect(
    "upserts the placeholder for the payload id when the history ends with a user turn",
    () => {
      const test = fixture();

      return Effect.gen(function* () {
        const reply = yield* prepareReplyMessage({
          ...turn,
          uiMessages: [userMessage],
          assistantMessageId: "payload-id",
          startedAt: 1000,
        });

        expect(reply).toEqual({
          replyMessageId: "payload-id",
          startedAt: 1000,
          seedMessage: undefined,
        });
        expect(test.executeRaw).toHaveBeenCalledOnce();
        expect(test.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: "payload-id", conversationId: "conversation-1" },
            create: expect.objectContaining({
              id: "payload-id",
              triggeredById: "member-1",
              modelProvider: ModelProvider.OpenAICodex,
              modelId: "gpt-5",
              message: expect.objectContaining({
                metadata: { timing: { startedAt: 1000, steps: [] } },
              }),
            }),
          }),
        );
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("mints a reply id and stamps the clock when the payload carries neither", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* TestClock.setTime(5000);

      const reply = yield* prepareReplyMessage({ ...turn, uiMessages: [userMessage] });

      expect(reply.seedMessage).toBeUndefined();
      expect(reply.startedAt).toBe(5000);
      expect(reply.replyMessageId).toMatch(/^[a-z0-9]{24}$/);
      expect(test.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            id: reply.replyMessageId,
            message: expect.objectContaining({
              metadata: { timing: { startedAt: 5000, steps: [] } },
            }),
          }),
        }),
      );
    }).pipe(Effect.provide(test.layer));
  });
});
