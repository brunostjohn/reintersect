import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ScheduleProfileRefreshOptions } from "#memory/scheduling";
import type { RenderedMemoryEntry } from "#memory/types";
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
import { Array, Effect, Exit, Layer, TestClock } from "effect";
import { MemoryScheduling } from "#memory/scheduling";
import {
  capMemoryWindow,
  loadMemoryWindow,
  MEMORY_PRIOR_TAIL_EVENTS,
  MEMORY_WINDOW_MAX_EVENTS,
  memoryWindowHash,
} from "#memory/watermark";
import { MemorySchedulingNoop, memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const CONVERSATION_ID = "memory-watermark-conversation";
const UPLOAD_ID = "memory-watermark-upload";
const WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");
const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");
const EDITED_AT = new Date("2026-09-14T10:00:00.000Z");
const MODEL_RETURNED_AT = new Date("2026-09-14T11:00:00.000Z");

const bulkSortPath = (index: number) => `b${String(index).padStart(4, "0")}`;

const REPLY_PARTS = [
  { type: "step-start" },
  { type: "text", text: "The deploy path is dev then main." },
  {
    type: "tool-RunCommand",
    toolCallId: "call-1",
    state: "output-available",
    input: { command: "pnpm deploy" },
    output: { exitCode: 0 },
  },
] satisfies TranscriptPart[];

const memoryLayer = (scheduling: Layer.Layer<MemoryScheduling>) =>
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, scheduling),
    ),
  );

const testLayer = memoryLayer(MemorySchedulingNoop);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedConversation = Effect.fn("test.seedConversation")(function* (
  sortPaths: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Memory watermark",
    },
  });
  yield* Effect.forEach(
    sortPaths,
    (sortPath) =>
      Effect.gen(function* () {
        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: `${sortPath}-message`,
            conversationId: CONVERSATION_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc(`Message ${sortPath}`),
            createdAt: WRITTEN_AT,
            updatedAt: WRITTEN_AT,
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
      }),
    { concurrency: 1 },
  );
});

const seedReply = Effect.fn("test.seedReply")(function* (sortPath: string) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const message = { id: `${sortPath}-message`, parts: REPLY_PARTS };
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
      createdAt: WRITTEN_AT,
      ...transcriptMessageData({ message, rows, seededAt: WRITTEN_AT }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...parentEvent, conversationId: CONVERSATION_ID, assistantMessageId: message.id },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));
});

const seedBulkConversation = Effect.fn("test.seedBulkConversation")(function* (count: number) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Memory watermark at the event cap",
    },
  });
  yield* db.memberAgentConversationUserMessage.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `${bulkSortPath(index)}-message`,
      conversationId: CONVERSATION_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc(`Message ${index}`),
      createdAt: WRITTEN_AT,
      updatedAt: WRITTEN_AT,
    })),
  });
  yield* db.memberAgentConversationEvent.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `${bulkSortPath(index)}-event`,
      conversationId: CONVERSATION_ID,
      sortPath: bulkSortPath(index),
      userMessageId: `${bulkSortPath(index)}-message`,
    })),
  });
});

interface SeedCursorOptions {
  readonly lastExtractedAt: Date;
  readonly lastExtractedSortPath: string;
  readonly lastWindowHash?: string;
}

const seedCursor = Effect.fn("test.seedCursor")(function* (data: SeedCursorOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemoryConversationCursor.create({
    data: {
      conversationId: CONVERSATION_ID,
      lastExtractedEventId: `${data.lastExtractedSortPath}-event`,
      lastExtractedSortPath: data.lastExtractedSortPath,
      lastExtractedAt: data.lastExtractedAt,
      lastWindowHash: data.lastWindowHash ?? "unrelated-hash",
    },
  });
});

const entry = (eventId: string, text: string) =>
  ({
    placement: "new",
    eventId,
    sortPath: eventId,
    role: "person",
    authorMemberId: null,
    servingRequestOfMemberId: null,
    observedOn: EXTRACTED_AT.toISOString(),
    context: false,
    evidenceFor: null,
    repositoryHandle: null,
    text,
    identity: {
      kind: "agentConversation",
      conversationId: CONVERSATION_ID,
      messageId: null,
      eventId,
      authorMemberId: null,
    },
  }) satisfies RenderedMemoryEntry;

describe("loadMemoryWindow", () => {
  it.effect("reads the events after the cursor in sort path order", () =>
    Effect.gen(function* () {
      yield* seedConversation(["a1", "a2", "a3"]);
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a1" });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2", "a3"]);
      expect(window.expectedSortPath).toBe("a1");
      expect(window.unchanged).toBe(false);
      expect(window.atEventCap).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("bounds source events and ignores edits after the backfill cutoff", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation(["a1", "a2", "a3"]);
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a1" });
      yield* db.memberAgentConversationUserMessage.update({
        where: { id: "a1-message" },
        data: { updatedAt: MODEL_RETURNED_AT },
      });
      yield* db.memberAgentConversationUserMessage.update({
        where: { id: "a3-message" },
        data: { createdAt: MODEL_RETURNED_AT, updatedAt: MODEL_RETURNED_AT },
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID, EDITED_AT);

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
      expect(window.priorEvents.map(({ sortPath }) => sortPath)).toEqual(["a1"]);
      expect(window.readAt).toEqual(EDITED_AT);
      expect(window.expectedSortPath).toBe("a1");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("carries the events before the cursor as the prior tail", () =>
    Effect.gen(function* () {
      yield* seedConversation(["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"]);
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a7" });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a8"]);
      expect(window.priorEvents).toHaveLength(MEMORY_PRIOR_TAIL_EVENTS);
      expect(window.priorEvents.map(({ sortPath }) => sortPath)).toEqual([
        "a2",
        "a3",
        "a4",
        "a5",
        "a6",
        "a7",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reassembles an assistant reply and leaves its segment events out", () =>
    Effect.gen(function* () {
      yield* seedConversation(["a1", "a3"]);
      yield* seedReply("a2");
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a2" });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);
      const reply = { id: "a2-message", role: "assistant", parts: REPLY_PARTS };

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a3"]);
      expect(window.priorEvents.map(({ sortPath }) => sortPath)).toEqual(["a1", "a2"]);
      expect(window.priorEvents[1]?.assistantMessage?.message).toStrictEqual(reply);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads a reply whose item details are missing as an empty message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation(["a1"]);
      yield* seedReply("a2");
      yield* db.memberAgentConversationAssistantItemDetail.deleteMany({
        where: { conversationId: CONVERSATION_ID },
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a1", "a2"]);
      expect(window.events[1]?.assistantMessage?.message).toStrictEqual({
        id: "a2-message",
        role: "assistant",
        parts: [],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("has no prior tail before the first extraction", () =>
    Effect.gen(function* () {
      yield* seedConversation(["a1", "a2"]);

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.priorEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("carries the attachments a person shared with the message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation(["a1"]);
      yield* db.fileUpload.create({
        data: {
          id: UPLOAD_ID,
          agentConversationAttachment: { create: { position: 0, userMessageId: "a1-message" } },
          agentConversationId: CONVERSATION_ID,
          bucket: "aphrodite",
          derivative: {
            create: {
              caption: "A screenshot of the failed delivery.",
              derivationRevision: 1,
              embeddingText: "",
              extractedText: "",
              ocrText: "500 from the endpoint",
            },
          },
          fileName: "checkout-500.png",
          fileSize: 2048,
          memberId: BRUNO_MEMBER_ID,
          mimeType: "image/png",
          objectUrl: `${REINTERSECT_ORG_ID}/uploads/${UPLOAD_ID}`,
          status: "Uploaded",
        },
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.events[0]?.userMessage?.attachments).toEqual([
        {
          position: 0,
          fileUpload: {
            derivative: {
              caption: "A screenshot of the failed delivery.",
              derivationRevision: 1,
              extractedText: "",
              ocrText: "500 from the endpoint",
              summaryShort: "",
              summaryText: "",
            },
            fileName: "checkout-500.png",
            fileSize: 2048,
            id: UPLOAD_ID,
            mimeType: "image/png",
            objectUrl: `${REINTERSECT_ORG_ID}/uploads/${UPLOAD_ID}`,
            status: "Uploaded",
            videoAsset: null,
          },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "reports a window that filled the event cap",
    () =>
      Effect.gen(function* () {
        yield* seedBulkConversation(MEMORY_WINDOW_MAX_EVENTS + 1);

        const window = yield* loadMemoryWindow(CONVERSATION_ID);

        expect(window.events).toHaveLength(MEMORY_WINDOW_MAX_EVENTS);
        expect(window.atEventCap).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect("rewinds an edit that landed between the window read and the cursor advance", () =>
    Effect.gen(function* () {
      const agentMemory = yield* AgentMemory;
      const db = yield* PrismaService;

      yield* TestClock.setTime(EXTRACTED_AT);
      yield* seedConversation(["a1", "a2"]);

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      yield* TestClock.setTime(MODEL_RETURNED_AT);
      yield* db.memberAgentConversationUserMessage.update({
        where: { id: "a2-message" },
        data: { content: doc("Edited while the model was running"), updatedAt: EDITED_AT },
      });
      yield* agentMemory.cursors.advanceConversation({
        conversationId: CONVERSATION_ID,
        expectedSortPath: window.expectedSortPath,
        extractedAt: window.readAt,
        next: {
          eventId: "a2-event",
          extractionVersion: "test",
          sortPath: "a2",
          windowHash: window.windowHash,
        },
      });

      const replayed = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.readAt).toStrictEqual(EXTRACTED_AT);
      expect(replayed.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("short circuits when the window has not changed", () =>
    Effect.gen(function* () {
      yield* seedConversation(["a1", "a2"]);
      yield* seedCursor({
        lastExtractedAt: EXTRACTED_AT,
        lastExtractedSortPath: "a1",
        lastWindowHash: memoryWindowHash([{ id: "a2-event" }]),
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.unchanged).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-reads a rewound window even when it hashes to what was last extracted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation(["a1", "a2"]);
      yield* seedCursor({
        lastExtractedAt: EXTRACTED_AT,
        lastExtractedSortPath: "a2",
        lastWindowHash: memoryWindowHash([{ id: "a2-event" }]),
      });
      yield* db.memberAgentConversationUserMessage.update({
        where: { id: "a2-message" },
        data: { content: doc("Edited message"), updatedAt: EDITED_AT },
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
      expect(window.windowHash).toBe(memoryWindowHash([{ id: "a2-event" }]));
      expect(window.unchanged).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rewinds past an edited message and retracts memories from removed events", () => {
    const scheduled: ScheduleProfileRefreshOptions[] = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation(["a1", "a2", "a3"]);
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a3" });
      yield* db.memberAgentConversationUserMessage.update({
        where: { id: "a2-message" },
        data: { content: doc("Edited message"), updatedAt: EDITED_AT },
      });
      yield* db.agentMemory.create({
        data: {
          id: "memory-from-removed-event",
          organizationId: REINTERSECT_ORG_ID,
          scopeKind: "workspace",
          scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
          kind: "knowledge",
          text: "A fact read from a message that no longer exists.",
          contentHash: "removed-event-fact-hash",
          provenance: {
            create: {
              sourceKind: "agentConversation",
              sourceKey: "agentConversation:removed",
              conversationId: CONVERSATION_ID,
              eventId: "deleted-event",
              observedAt: EXTRACTED_AT,
            },
          },
        },
      });

      const window = yield* loadMemoryWindow(CONVERSATION_ID);
      const retracted = yield* db.agentMemory.findUniqueOrThrow({
        where: { id: "memory-from-removed-event" },
      });

      expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2", "a3"]);
      expect(window.expectedSortPath).toBe("a3");
      expect(retracted.retractedReason).toBe("source_removed");
      expect(retracted.supersededAt).not.toBeNull();
      expect(scheduled).toStrictEqual([
        {
          bypassThrottle: true,
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
        },
      ]);
    }).pipe(
      Effect.provide(
        memoryLayer(
          Layer.succeed(MemoryScheduling, {
            ...memorySchedulingNoop,
            scheduleProfileRefresh: (options) => Effect.sync(() => void scheduled.push(options)),
          }),
        ),
      ),
    );
  });

  it.effect("fails the cursor advance when another run moved it first", () =>
    Effect.gen(function* () {
      const agentMemory = yield* AgentMemory;

      yield* seedConversation(["a1", "a2"]);
      yield* seedCursor({ lastExtractedAt: EXTRACTED_AT, lastExtractedSortPath: "a1" });

      const exit = yield* agentMemory.cursors
        .advanceConversation({
          conversationId: CONVERSATION_ID,
          expectedSortPath: "stale",
          extractedAt: EXTRACTED_AT,
          next: {
            eventId: "a2-event",
            extractionVersion: "test",
            sortPath: "a2",
            windowHash: "hash",
          },
        })
        .pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("capMemoryWindow", () => {
  it("keeps the oldest prefix that fits the budget", () => {
    const capped = capMemoryWindow({
      budgetChars: 10,
      entries: [entry("a1", "12345"), entry("a2", "12345"), entry("a3", "12345")],
    });

    expect(capped.entries.map(({ eventId }) => eventId)).toEqual(["a1", "a2"]);
    expect(capped.truncated).toBe(true);
  });

  it("keeps the whole window when it fits", () => {
    const capped = capMemoryWindow({
      budgetChars: 100,
      entries: [entry("a1", "12345"), entry("a2", "12345")],
    });

    expect(capped.entries).toHaveLength(2);
    expect(capped.entries.map(({ text }) => text)).toEqual(["12345", "12345"]);
    expect(capped.truncated).toBe(false);
  });

  it("clips a lone oversize entry to the budget so the cursor can advance", () => {
    const capped = capMemoryWindow({ budgetChars: 3, entries: [entry("a1", "12345")] });

    expect(capped.entries).toHaveLength(1);
    expect(capped.entries[0]?.text).toBe("123 [truncated]");
    expect(capped.truncated).toBe(false);
  });
});
