import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { skipSeededConversationEvents } from "#memory/seededCursor";
import { loadMemoryWindow } from "#memory/watermark";

const CONVERSATION_ID = "memory-seeded-conversation";

const SEEDED_AT = new Date("2026-09-29T09:00:00.000Z");

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const addMessage = Effect.fn("test.addMessage")(function* (sortPath: string) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: `${sortPath}-message`,
      conversationId: CONVERSATION_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc(`Message ${sortPath}`),
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: `${sortPath}-event`,
      conversationId: CONVERSATION_ID,
      sortPath,
      userMessageId: `${sortPath}-message`,
    },
  });
});

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Seeded chat",
    },
  });
  yield* Effect.forEach(["a", "b"], addMessage, { concurrency: 1 });
});

describe("skipSeededConversationEvents", () => {
  it.effect("extracts only what comes after the seeded events", () =>
    Effect.gen(function* () {
      yield* seedConversation;

      const started = yield* skipSeededConversationEvents({
        conversationId: CONVERSATION_ID,
        throughEventId: "b-event",
        extractedAt: SEEDED_AT,
      });

      yield* addMessage("c");

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(started).toBe(true);
      expect(Array.map(window.events, ({ id }) => id)).toEqual(["c-event"]);
      expect(Array.map(window.priorEvents, ({ id }) => id)).toEqual(["a-event", "b-event"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the cursor alone when it already exists or the event is unknown", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation;

      const unknown = yield* skipSeededConversationEvents({
        conversationId: CONVERSATION_ID,
        throughEventId: "missing-event",
        extractedAt: SEEDED_AT,
      });
      const first = yield* skipSeededConversationEvents({
        conversationId: CONVERSATION_ID,
        throughEventId: "a-event",
        extractedAt: SEEDED_AT,
      });
      const again = yield* skipSeededConversationEvents({
        conversationId: CONVERSATION_ID,
        throughEventId: "b-event",
        extractedAt: SEEDED_AT,
      });
      const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
        where: { conversationId: CONVERSATION_ID },
      });

      expect([unknown, first, again]).toEqual([false, true, false]);
      expect(cursor.lastExtractedEventId).toBe("a-event");
    }).pipe(Effect.provide(testLayer)),
  );
});
