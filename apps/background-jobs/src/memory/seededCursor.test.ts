import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaClientService, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { skipSeededConversationEvents } from "#memory/seededCursor";
import { loadMemoryWindow, memoryWindowHash } from "#memory/watermark";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const CONVERSATION_ID = "memory-seeded-conversation";

const SEEDED_AT = new Date("2026-09-29T09:00:00.000Z");

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, MemorySchedulingNoop),
  ),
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

const addReply = Effect.fn("test.addReply")(function* (sortPath: string) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const message = {
    id: `${sortPath}-message`,
    parts: [{ type: "step-start" }, { type: "text", text: "Seeded before the cursor started." }],
  } satisfies TranscriptRowsOptions["message"];
  const parentEvent = { id: `${sortPath}-event`, sortPath };
  const rows = transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent,
    message,
    settled: true,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: message.id,
      conversationId: CONVERSATION_ID,
      ...transcriptMessageData({ message, rows, seededAt: SEEDED_AT }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...parentEvent, conversationId: CONVERSATION_ID, assistantMessageId: message.id },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));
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

  it.effect("hashes only the top-level events it skips", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation;
      yield* addReply("a5");
      yield* skipSeededConversationEvents({
        conversationId: CONVERSATION_ID,
        throughEventId: "b-event",
        extractedAt: SEEDED_AT,
      });

      const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
        where: { conversationId: CONVERSATION_ID },
      });

      expect(cursor.lastWindowHash).toBe(
        memoryWindowHash([{ id: "a-event" }, { id: "a5-event" }, { id: "b-event" }]),
      );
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
