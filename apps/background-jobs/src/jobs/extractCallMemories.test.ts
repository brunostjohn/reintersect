import type { CallSummary } from "@reintersect/calls";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  RedisClientService,
  RedisKeyValueStoreLayer,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  ConfigProvider,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Redacted,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { ExtractCallMemories } from "#jobs/extractCallMemories";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const CALL_ID = "memory-extraction-call";
const POST_ID = `${CALL_ID}-post`;
const TRANSCRIPT_VERSION = 1;
const MEMORY_TEXT = "The search rewrite ships on 30 September 2026.";
const CALL_STARTED_AT = new Date("2026-09-22T14:00:00.000Z");
const EXTRACTED_AT = new Date("2026-09-23T09:00:00.000Z");
const LOCK_KEY = `agent-memory::extract::call::${CALL_ID}`;
const LOCK_WAIT_PAST_TIMEOUT = Duration.seconds(25);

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
                text: "The search rewrite ships on 30 September 2026.",
                kind: "decision",
                scope: { kind: "circle", circleHandle: "c1" },
                aboutMember: null,
                validUntil: null,
                operation: "add",
                supersedes: null,
                sources: [{ messageHandle: "s2", quote: null }],
                salience: "core",
                entities: [],
                relations: [],
                dueOn: null,
                tag: null,
              },
            ],
            clarifications: [
              {
                kind: "role_handover",
                role: "the search rewrite",
                newHolder: "m1",
                candidates: [],
                question: "Who is handing the search rewrite over?",
              },
            ],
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

const synced: string[] = [];
const refreshedScopes: string[] = [];
const clarifications: Array<Record<string, unknown>> = [];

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
    scheduleProfileRefresh: ({ scopeKey }) =>
      Effect.sync(() => {
        refreshedScopes.push(scopeKey);
      }),
    scheduleMemoryClarification: (options) =>
      Effect.sync(() => {
        clarifications.push({ ...options });
      }),
  }),
  AiObservabilityDisabled,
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

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Search rewrite ships on 30 September",
  overview: { text: "The circle settled the search rewrite ship date.", cites: ["s2"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Search rewrite",
      purpose: "decide",
      items: [{ _tag: "agreement", text: MEMORY_TEXT, cites: ["s2"] }],
    },
  ],
};

const seedCall = Effect.fn("test.seedCall")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("Quick sync on the search rewrite timeline."),
      createdAt: CALL_STARTED_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite sync"),
      updatedAt: CALL_STARTED_AT,
    },
  });
  yield* db.call.create({
    data: {
      id: CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${CALL_ID}-share`,
      roomName: `call_${CALL_ID}`,
      startedAt: CALL_STARTED_AT,
      timelineOriginMs: BigInt(CALL_STARTED_AT.getTime()),
      transcriptVersion: TRANSCRIPT_VERSION,
      processingStatus: "ready",
      summary: SUMMARY,
      summaryTranscriptVersion: TRANSCRIPT_VERSION,
      participants: {
        create: [
          {
            id: `${CALL_ID}-bruno`,
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            firstJoinedAt: CALL_STARTED_AT,
          },
          {
            id: `${CALL_ID}-fabia`,
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
            firstJoinedAt: CALL_STARTED_AT,
          },
        ],
      },
    },
  });
  yield* db.callListenSession.create({
    data: {
      id: `${CALL_ID}-listen`,
      callId: CALL_ID,
      runId: `${CALL_ID}-run`,
      startedAt: CALL_STARTED_AT,
    },
  });
  yield* db.callTranscriptSegment.createMany({
    data: [
      {
        id: `${CALL_ID}-segment-1`,
        callId: CALL_ID,
        transcriptVersion: TRANSCRIPT_VERSION,
        seq: 1,
        participantId: `${CALL_ID}-bruno`,
        listenSessionId: `${CALL_ID}-listen`,
        trackSid: `${CALL_ID}-bruno-track`,
        startMs: 0,
        endMs: 3000,
        text: "Where did we land on the ship date?",
        wordCount: 7,
      },
      {
        id: `${CALL_ID}-segment-2`,
        callId: CALL_ID,
        transcriptVersion: TRANSCRIPT_VERSION,
        seq: 2,
        participantId: `${CALL_ID}-fabia`,
        listenSessionId: `${CALL_ID}-listen`,
        trackSid: `${CALL_ID}-fabia-track`,
        startMs: 4000,
        endMs: 8000,
        text: "The search rewrite ships on the 30th of September.",
        wordCount: 9,
      },
    ],
  });
});

const recordedMemories = Effect.fn("test.recordedMemories")(function* () {
  const db = yield* PrismaService;

  return yield* db.agentMemory.findMany({
    where: { text: MEMORY_TEXT },
    include: { provenance: true },
  });
});

const resetSpies = () => {
  modelMocks.calls.length = 0;
  synced.length = 0;
  refreshedScopes.length = 0;
  clarifications.length = 0;
};

describe("ExtractCallMemories", () => {
  it.effect(
    "records circle memories from the transcript with call provenance and queues the sync",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        resetSpies();
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedCall();

        yield* ExtractCallMemories.run(
          { callId: CALL_ID, transcriptVersion: TRANSCRIPT_VERSION },
          Option.none(),
        );

        const memories = yield* recordedMemories();
        const events = yield* posthog.getCapturedEvents;
        const extracted = events.find(({ event }) => event === "agent_memory_extracted");

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(memories).toHaveLength(1);
        expect(memories[0]).toMatchObject({
          scopeKind: "circle",
          scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          aboutMemberId: null,
        });
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "call",
            sourceKey: `call:${CALL_ID}:v${TRANSCRIPT_VERSION}:s2`,
            callId: CALL_ID,
            postId: POST_ID,
            authorMemberId: FABIA_MEMBER_ID,
          }),
        ]);
        expect(synced).toEqual([memories[0]?.id]);
        expect(refreshedScopes).toEqual([`circle:${ALL_HANDS_TEAM_ID}`]);
        expect(clarifications).toEqual([
          {
            candidateMemberIds: [],
            newHolderMemberId: BRUNO_MEMBER_ID,
            postId: POST_ID,
            question: "Who is handing the search rewrite over?",
            role: "the search rewrite",
            roleSlug: "the-search-rewrite",
          },
        ]);
        expect(extracted?.properties).toMatchObject({
          $insert_id: `memory-call-${CALL_ID}-v${TRANSCRIPT_VERSION}`,
          added: 1,
          post_id: POST_ID,
          mode: "work",
          source_kind: "call",
          trigger: "call",
          circle_scope_count: 1,
          kind_decision: 1,
          coding_conversation: false,
          window_truncated: false,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing while memory is turned off",
    () =>
      Effect.gen(function* () {
        resetSpies();
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedCall();

        yield* ExtractCallMemories.run(
          { callId: CALL_ID, transcriptVersion: TRANSCRIPT_VERSION },
          Option.none(),
        ).pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
        );

        const memories = yield* recordedMemories();

        expect(modelMocks.calls).toEqual([]);
        expect(memories).toEqual([]);
        expect(synced).toEqual([]);
        expect(clarifications).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "steps aside while another run holds the call's extraction lock",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        resetSpies();
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedCall();

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* redis.synchronizedMutex(LOCK_KEY).awaitLock;

            const run = yield* Effect.fork(
              ExtractCallMemories.run(
                { callId: CALL_ID, transcriptVersion: TRANSCRIPT_VERSION },
                Option.none(),
              ),
            );

            yield* TestClock.adjust(LOCK_WAIT_PAST_TIMEOUT);
            yield* Fiber.join(run);
          }),
        );

        const memories = yield* recordedMemories();

        expect(modelMocks.calls).toEqual([]);
        expect(memories).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
