import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { persistAssistantResponse } from "./persistAssistantResponse";

const CHAT_ID = "persist-response-budget";
const STREAM_ID = "persist-response-stream";
const responseMessage = {
  id: "persist-response-message",
  role: "assistant",
  parts: [{ type: "text", text: "Saved reply.", state: "done" }],
} as AgentUIMessage;

const options = {
  chatId: CHAT_ID,
  streamId: STREAM_ID,
  memberId: BRUNO_MEMBER_ID,
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelId: "claude",
  responseMessage,
};

const createConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      ongoingStreamId: STREAM_ID,
    },
  });
});

describe("assistant response persistence transaction", () => {
  it.live(
    "commits the reply and lifecycle after a write takes longer than five seconds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createConversation;

        const delayedUpsert: typeof db.memberAgentConversationAssistantMessage.upsert = (args) =>
          db.memberAgentConversationAssistantMessage
            .upsert(args)
            .pipe(Effect.zipLeft(Effect.sleep("6 seconds")));
        const delayedDb = {
          ...db,
          memberAgentConversationAssistantMessage: {
            ...db.memberAgentConversationAssistantMessage,
            upsert: delayedUpsert,
          },
        };

        yield* persistAssistantResponse(options).pipe(
          Effect.provideService(PrismaService, delayedDb),
        );

        const message = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: responseMessage.id },
        });
        const chat = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: CHAT_ID },
        });

        expect(message.message).toMatchObject({ parts: responseMessage.parts });
        expect(chat.ongoingStreamId).toBeNull();
        expect(chat.lastRespondedById).toBe(BRUNO_MEMBER_ID);
        expect(chat.messageCount).toBe(1);
        expect(chat.eventCount).toBe(1);

        yield* persistAssistantResponse(options);

        expect(
          yield* db.memberAgentConversationEvent.count({ where: { conversationId: CHAT_ID } }),
        ).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect("does not clear a newer stream when replaying a completed response", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createConversation;
      yield* db.memberAgentConversation.update({
        where: { id: CHAT_ID },
        data: { ongoingStreamId: "newer-stream" },
      });
      yield* persistAssistantResponse(options);

      const chat = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: CHAT_ID },
      });

      expect(chat.ongoingStreamId).toBe("newer-stream");
      expect(chat.lastRespondedById).toBeNull();
      expect(chat.messageCount).toBe(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "keeps the reply, rolls back event and lifecycle if the final counter update fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createConversation;

        const failedDb = {
          ...db,
          $executeRaw: () => Effect.dieMessage("simulated counter update failure"),
        };
        const result = yield* persistAssistantResponse(options).pipe(
          Effect.provideService(PrismaService, failedDb),
          Effect.exit,
        );

        expect(Exit.isFailure(result)).toBe(true);

        const message = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: responseMessage.id },
        });

        expect(message.message).toMatchObject({ parts: responseMessage.parts });
        expect(
          yield* db.memberAgentConversationEvent.count({ where: { conversationId: CHAT_ID } }),
        ).toBe(0);

        const chat = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: CHAT_ID },
        });

        expect(chat.ongoingStreamId).toBe(STREAM_ID);
        expect(chat.lastRespondedById).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
