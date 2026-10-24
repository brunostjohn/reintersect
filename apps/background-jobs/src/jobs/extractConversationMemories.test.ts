import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { ExtractConversationMemories } from "#jobs/extractConversationMemories";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { MEMORY_WINDOW_MAX_EVENTS, memoryWindowHash } from "#memory/watermark";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const CONVERSATION_ID = "memory-extraction-conversation";
const CAPPED_CONVERSATION_ID = "memory-extraction-capped-conversation";
const REPLAYED_CONVERSATION_ID = "memory-extraction-replayed-conversation";
const DELETED_CONVERSATION_ID = "memory-extraction-deleted-conversation";
const PENDING_ATTACHMENT_CONVERSATION_ID = "memory-extraction-pending-attachment-conversation";
const PENDING_UPLOAD_ID = "memory-extraction-pending-upload";
const WINDOW_WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");
const WINDOW_EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");
const MESSAGE_ID = "memory-extraction-message";
const EVENT_ID = "memory-extraction-event";
const MEMORY_TEXT = "Bruno moved to Lisbon in September 2026 and is still unpacking boxes.";

const modelMocks = vi.hoisted(() => ({ calls: [] as string[] }));

vi.mock("#memory/model", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  const openRouterCall = (call: "initial" | "repair") => ({
    call,
    route: "openrouter" as const,
    provider: "OpenRouter" as const,
    model: "test-memory-model",
    promptVersion: "test-prompt",
    reasoningEffort: "low" as const,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReportingExclusive: false,
    },
    costUsd: null,
    durationMs: 0,
    fallbackReason: undefined,
  });

  return {
    extractMemories: () =>
      EffectRuntime.sync(() => {
        modelMocks.calls.push("initial");

        return {
          ...openRouterCall("initial"),
          wire: {
            memories: [
              {
                text: "Bruno moved to Lisbon in September 2026 and is still unpacking boxes.",
                kind: "personal",
                scope: { kind: "member", memberHandle: "m1" },
                aboutMember: "m1",
                validUntil: null,
                operation: "add",
                supersedes: null,
                sources: [{ messageHandle: "s1", quote: null }],
                salience: "detail",
                entities: [],
                relations: [],
              },
            ],
            clarifications: [],
          },
        };
      }),
    repairMemoryExtraction: () =>
      EffectRuntime.sync(() => {
        modelMocks.calls.push("repair");

        return { ...openRouterCall("repair"), wire: { memories: [], clarifications: [] } };
      }),
  };
});

interface RescheduleCall {
  readonly attachmentsWaited: boolean;
  readonly delayMs: number;
}

const synced: string[] = [];
const rescheduled: RescheduleCall[] = [];
const refreshedScopes: string[] = [];

const StubsLayer = Layer.mergeAll(
  TypeSafeUnconfiguredTestLayer,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: (memoryId: string) =>
      Effect.sync(() => {
        synced.push(memoryId);
      }),
    scheduleMemoriesSync: (memoryIds) =>
      Effect.sync(() => {
        synced.push(...memoryIds);
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    rescheduleConversationExtraction: ({ attachmentsWaited = false, delayMs }) =>
      Effect.sync(() => {
        rescheduled.push({ attachmentsWaited, delayMs });
      }),
    scheduleProfileRefresh: ({ scopeKey }) =>
      Effect.sync(() => {
        refreshedScopes.push(scopeKey);
      }),
  }),
  Layer.succeed(GithubCoding, {
    listRepositoriesCached: () => Effect.succeed([]),
  } as never),
  Layer.succeed(CodingEnvironmentVariables, {
    effective: () => Effect.succeed({ sensitiveValues: [] }),
  } as never),
  AiObservabilityDisabled,
  MemoryRepositoryAccessAllowAll,
  UserModelCredentialsTestLayer,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
      StubsLayer,
    ),
  ),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedConversation = Effect.fn("test.seedConversation")(function* (options: {
  readonly deleted: boolean;
  readonly id: string;
}) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: options.id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Moving to Lisbon",
      deletedAt: options.deleted ? new Date("2026-09-14T08:00:00.000Z") : null,
    },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: `${options.id}-${MESSAGE_ID}`,
      conversationId: options.id,
      authorId: BRUNO_MEMBER_ID,
      content: doc("I moved to Lisbon this month and I am still unpacking boxes."),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: `${options.id}-${EVENT_ID}`,
      conversationId: options.id,
      sortPath: "a1",
      userMessageId: `${options.id}-${MESSAGE_ID}`,
    },
  });
});

const windowSortPath = (index: number) => `w${String(index).padStart(4, "0")}`;

const windowEventId = (conversationId: string, index: number) =>
  `${conversationId}-${windowSortPath(index)}-event`;

const seedWindowConversation = Effect.fn("test.seedWindowConversation")(function* (options: {
  readonly count: number;
  readonly id: string;
}) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: options.id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Moving to Lisbon",
    },
  });
  yield* db.memberAgentConversationUserMessage.createMany({
    data: Array.makeBy(options.count, (index) => ({
      id: `${options.id}-${windowSortPath(index)}-message`,
      conversationId: options.id,
      authorId: BRUNO_MEMBER_ID,
      content: doc(`I moved to Lisbon and unpacked box ${index} this month.`),
      createdAt: WINDOW_WRITTEN_AT,
      updatedAt: WINDOW_WRITTEN_AT,
    })),
  });
  yield* db.memberAgentConversationEvent.createMany({
    data: Array.makeBy(options.count, (index) => ({
      id: windowEventId(options.id, index),
      conversationId: options.id,
      sortPath: windowSortPath(index),
      userMessageId: `${options.id}-${windowSortPath(index)}-message`,
    })),
  });
});

describe("ExtractConversationMemories", () => {
  it.effect(
    "records the extracted memories, advances the cursor and queues the search sync",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        modelMocks.calls.length = 0;
        synced.length = 0;
        rescheduled.length = 0;
        refreshedScopes.length = 0;
        yield* seedConversation({ deleted: false, id: CONVERSATION_ID });

        yield* ExtractConversationMemories.run({ conversationId: CONVERSATION_ID }, Option.none());

        const memories = yield* db.agentMemory.findMany({
          where: { text: MEMORY_TEXT },
          include: { provenance: true },
        });
        const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
          where: { conversationId: CONVERSATION_ID },
        });
        const events = yield* posthog.getCapturedEvents;
        const extracted = events.find(({ event }) => event === "agent_memory_extracted");

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(memories).toHaveLength(1);
        expect(memories[0]).toMatchObject({
          scopeKind: "member",
          scopeKey: `member:${BRUNO_MEMBER_ID}`,
          kind: "personal",
          memberId: BRUNO_MEMBER_ID,
          aboutMemberId: BRUNO_MEMBER_ID,
        });
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "agentConversation",
            conversationId: CONVERSATION_ID,
            userMessageId: `${CONVERSATION_ID}-${MESSAGE_ID}`,
            eventId: `${CONVERSATION_ID}-${EVENT_ID}`,
          }),
        ]);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(cursor.lastExtractedEventId).toBe(`${CONVERSATION_ID}-${EVENT_ID}`);
        expect(synced).toEqual([memories[0]?.id]);
        expect(rescheduled).toEqual([]);
        expect(refreshedScopes).toEqual([`member:${BRUNO_MEMBER_ID}`]);
        expect(extracted?.properties).toMatchObject({
          added: 1,
          conversation_id: CONVERSATION_ID,
          mode: "personal",
          source_kind: "agentConversation",
          trigger: "turn",
          member_scope_count: 1,
          kind_personal: 1,
          repair_attempted: false,
          window_truncated: false,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "advances the cursor and reschedules at once when the window filled the event cap",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        rescheduled.length = 0;
        yield* seedWindowConversation({
          count: MEMORY_WINDOW_MAX_EVENTS + 1,
          id: CAPPED_CONVERSATION_ID,
        });

        yield* ExtractConversationMemories.run(
          { conversationId: CAPPED_CONVERSATION_ID },
          Option.none(),
        );

        const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
          where: { conversationId: CAPPED_CONVERSATION_ID },
        });

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(cursor.lastExtractedSortPath).toBe(windowSortPath(MEMORY_WINDOW_MAX_EVENTS - 1));
        expect(rescheduled).toEqual([{ attachmentsWaited: false, delayMs: 0 }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops the continuation when the replayed window has not changed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        rescheduled.length = 0;
        yield* seedWindowConversation({ count: 2, id: REPLAYED_CONVERSATION_ID });
        yield* db.agentMemoryConversationCursor.create({
          data: {
            conversationId: REPLAYED_CONVERSATION_ID,
            lastExtractedEventId: windowEventId(REPLAYED_CONVERSATION_ID, 0),
            lastExtractedSortPath: windowSortPath(0),
            lastExtractedAt: WINDOW_EXTRACTED_AT,
            lastWindowHash: memoryWindowHash([{ id: windowEventId(REPLAYED_CONVERSATION_ID, 1) }]),
          },
        });

        yield* ExtractConversationMemories.run(
          { conversationId: REPLAYED_CONVERSATION_ID },
          Option.none(),
        );

        expect(modelMocks.calls).toEqual([]);
        expect(rescheduled).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits once for a pending derivative and then extracts regardless",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        rescheduled.length = 0;
        yield* seedConversation({ deleted: false, id: PENDING_ATTACHMENT_CONVERSATION_ID });
        yield* db.fileUpload.create({
          data: {
            id: PENDING_UPLOAD_ID,
            agentConversationAttachment: {
              create: {
                position: 0,
                userMessageId: `${PENDING_ATTACHMENT_CONVERSATION_ID}-${MESSAGE_ID}`,
              },
            },
            agentConversationId: PENDING_ATTACHMENT_CONVERSATION_ID,
            bucket: "aphrodite",
            derivative: {
              create: {
                caption: "",
                derivationRevision: 0,
                embeddingText: "",
                extractedText: "",
                ocrText: "",
              },
            },
            fileName: "moving-boxes.png",
            fileSize: 2048,
            memberId: BRUNO_MEMBER_ID,
            mimeType: "image/png",
            objectUrl: `${REINTERSECT_ORG_ID}/uploads/${PENDING_UPLOAD_ID}`,
            status: "Uploaded",
          },
        });

        yield* ExtractConversationMemories.run(
          { conversationId: PENDING_ATTACHMENT_CONVERSATION_ID },
          Option.none(),
        );

        const waited = yield* db.agentMemoryConversationCursor.findUnique({
          where: { conversationId: PENDING_ATTACHMENT_CONVERSATION_ID },
        });

        expect(modelMocks.calls).toEqual([]);
        expect(waited).toBeNull();
        expect(rescheduled).toEqual([
          { attachmentsWaited: true, delayMs: MEMORY_EXTRACTION_DELAY_MS },
        ]);

        yield* ExtractConversationMemories.run(
          { attachmentsWaited: true, conversationId: PENDING_ATTACHMENT_CONVERSATION_ID },
          Option.none(),
        );

        const cursor = yield* db.agentMemoryConversationCursor.findUniqueOrThrow({
          where: { conversationId: PENDING_ATTACHMENT_CONVERSATION_ID },
        });

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(rescheduled).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a deleted conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        yield* seedConversation({ deleted: true, id: DELETED_CONVERSATION_ID });

        yield* ExtractConversationMemories.run(
          { conversationId: DELETED_CONVERSATION_ID },
          Option.none(),
        );

        const cursor = yield* db.agentMemoryConversationCursor.findUnique({
          where: { conversationId: DELETED_CONVERSATION_ID },
        });

        expect(modelMocks.calls).toEqual([]);
        expect(cursor).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
