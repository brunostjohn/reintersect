import type { MemoryBackfillPayload } from "#jobDefinitions/backfillAgentMemory";
import type { ExtractConversationMemoriesOptions } from "#memory/conversationExtraction";
import type { ScheduleBackfillOptions } from "#memory/scheduling";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { PosthogTest, UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Clock, type Context, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  BACKFILL_CONVERSATION_PAGE,
  BACKFILL_POST_PAGE,
  runMemoryBackfill,
} from "#memory/backfill";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const RUN_ID = "backfill-run-1";
const LONG_CONVERSATION_ID = "backfill-conversation-1";
const SEEDED_BASE_MS = Date.UTC(2020, 0, 1);

const extraction = vi.hoisted(() => ({
  calls: [] as string[],
  dieOnFirst: false,
  failFirst: false,
  routings: [] as string[],
  windowsLeft: new Map<string, number>(),
}));

vi.mock("#memory/conversationExtraction", async () => {
  const { Effect: EffectRuntime } = await import("effect");
  const counters = {
    added: 0,
    blockedByForget: 0,
    droppedInvalid: 0,
    droppedSecret: 0,
    skippedDuplicate: 0,
    superseded: 0,
  };

  return {
    NOTHING_EXTRACTED: { counters, eventsRemain: false },
    extractConversationMemoriesOnce: ({
      conversationId,
      routing,
    }: ExtractConversationMemoriesOptions) =>
      EffectRuntime.suspend(() => {
        extraction.calls.push(conversationId);
        extraction.routings.push(routing);

        const first = extraction.calls.length === 1;

        if (first && extraction.dieOnFirst)
          return EffectRuntime.dieMessage("The backfill hit an unexpected defect.");

        if (first && extraction.failFirst)
          return EffectRuntime.fail({
            _tag: "AiError",
            message: "The memory model refused the window.",
          });

        const left = extraction.windowsLeft.get(conversationId) ?? 0;

        extraction.windowsLeft.set(conversationId, Math.max(left - 1, 0));

        return EffectRuntime.succeed({
          counters: { ...counters, added: 1, superseded: 1 },
          eventsRemain: left > 0,
        });
      }),
  };
});

const scheduled = {
  backfills: [] as ScheduleBackfillOptions[],
  mirrors: [] as string[],
  posts: [] as string[],
  profiles: [] as string[],
};

const SchedulingStub = Layer.succeed(MemoryScheduling, {
  ...memorySchedulingNoop,
  scheduleProfileRefresh: ({ scopeKey }) =>
    Effect.sync(() => {
      scheduled.profiles.push(scopeKey);
    }),
  scheduleDecisionMirror: ({ decisionId }) =>
    Effect.sync(() => {
      scheduled.mirrors.push(decisionId);
    }),
  schedulePostExtraction: ({ postId }) =>
    Effect.sync(() => {
      scheduled.posts.push(postId);
    }),
  scheduleBackfill: (options) =>
    Effect.sync(() => {
      scheduled.backfills.push(options);
    }),
  scheduleMemoryReinforcement: () => Effect.void,
});

const unreached = <Identifier, Service>(tag: Context.Tag<Identifier, Service>) =>
  Layer.succeed(tag, {} as Service);

const UnreachedLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  unreached(CodingEnvironmentVariables),
  unreached(GithubCoding),
  unreached(KeyValueStore.KeyValueStore),
  unreached(OpenRouterClient.OpenRouterClient),
  unreached(SearchSyncScheduler),
  AiObservabilityDisabled,
  MemoryRepositoryAccessAllowAll,
  TypeSafeUnconfiguredTestLayer,
  UserModelCredentialsTestLayer,
);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), SchedulingStub, UnreachedLayer);

const resetRecorders = Effect.sync(() => {
  extraction.calls.length = 0;
  extraction.dieOnFirst = false;
  extraction.failFirst = false;
  extraction.routings.length = 0;
  extraction.windowsLeft.clear();
  scheduled.backfills.length = 0;
  scheduled.mirrors.length = 0;
  scheduled.posts.length = 0;
  scheduled.profiles.length = 0;
});

const payload = Effect.fn("test.backfillPayload")(function* (overrides: {
  readonly includePosts?: boolean;
  readonly phase: "decisions" | "conversations" | "posts";
}) {
  const now = yield* Clock.currentTimeMillis;

  return {
    cursor: null,
    includePosts: overrides.includePosts ?? false,
    organizationId: REINTERSECT_ORG_ID,
    phase: overrides.phase,
    progress: {
      added: 0,
      conversations: 0,
      decisions: 0,
      droppedInvalid: 0,
      failed: 0,
      posts: 0,
      skippedDuplicate: 0,
      startedAtMs: now,
      superseded: 0,
    },
    runId: RUN_ID,
  };
});

const seedConversations = Effect.fn("test.seedConversations")(function* (count: number) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `backfill-conversation-${index}`,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      lastMessageAt: new Date(SEEDED_BASE_MS + index * 1000),
      title: `Backfill conversation ${index}`,
    })),
  });
  yield* db.memberAgentConversationState.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `backfill-conversation-${index}`,
      messageCount: 2,
    })),
  });
});

const continuationOf = (
  previous: MemoryBackfillPayload,
  options: ScheduleBackfillOptions,
): MemoryBackfillPayload => ({
  cursor: options.cursor ?? null,
  includePosts: options.includePosts,
  organizationId: options.organizationId,
  phase: options.phase ?? "decisions",
  progress: options.progress ?? previous.progress,
  runId: options.runId,
});

const runPhaseToCompletion = Effect.fn("test.runPhaseToCompletion")(function* (
  initial: MemoryBackfillPayload,
) {
  const drained = yield* Effect.iterate(
    { next: Option.some(initial), pages: 0 },
    {
      while: ({ next }) => Option.exists(next, ({ phase }) => phase === initial.phase),
      body: ({ next, pages }) =>
        Effect.gen(function* () {
          const current = Option.getOrThrow(next);
          const before = scheduled.backfills.length;

          yield* runMemoryBackfill(current);

          return {
            next: Option.map(Array.get(scheduled.backfills, before), (options) =>
              continuationOf(current, options),
            ),
            pages: pages + 1,
          };
        }),
    },
  );

  return drained.pages;
});

describe("runMemoryBackfill", () => {
  it.effect(
    "hops from decisions to conversations when the workspace has no published decisions",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;

        yield* runMemoryBackfill(yield* payload({ phase: "decisions" }));

        expect(scheduled.mirrors).toEqual([]);
        expect(scheduled.backfills).toHaveLength(1);
        expect(scheduled.backfills[0]).toMatchObject({
          cursor: null,
          organizationId: REINTERSECT_ORG_ID,
          phase: "conversations",
          runId: RUN_ID,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "runs conversation extraction inline and completes the run",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* resetRecorders;

        yield* runMemoryBackfill(yield* payload({ phase: "conversations" }));

        const events = yield* posthog.getCapturedEvents;
        const completed = events.find(({ event }) => event === "agent_memory_backfill_completed");

        expect(extraction.calls.length).toBeGreaterThan(0);
        expect(scheduled.backfills).toEqual([]);
        expect(scheduled.profiles).toEqual([`workspace:${REINTERSECT_ORG_ID}`]);
        expect(completed?.properties).toMatchObject({
          added: extraction.calls.length,
          backfill_run_id: RUN_ID,
          conversations_processed: extraction.calls.length,
          include_posts: false,
          posts_processed: 0,
          superseded: extraction.calls.length,
          target_workspace_id: REINTERSECT_ORG_ID,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps every backfilled conversation on the OpenRouter route",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;
        yield* seedConversations(3);

        yield* runMemoryBackfill(yield* payload({ phase: "conversations" }));

        expect(extraction.routings.length).toBeGreaterThan(0);
        expect(Array.dedupe(extraction.routings)).toEqual(["openrouter"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drains every window of a long conversation before moving on",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* resetRecorders;
        yield* seedConversations(3);

        extraction.windowsLeft.set(LONG_CONVERSATION_ID, 2);

        yield* runMemoryBackfill(yield* payload({ phase: "conversations" }));

        const events = yield* posthog.getCapturedEvents;
        const completed = events.find(({ event }) => event === "agent_memory_backfill_completed");
        const windows = Array.filter(extraction.calls, (id) => id === LONG_CONVERSATION_ID);

        expect(windows).toHaveLength(3);
        expect(completed?.properties).toMatchObject({
          added: extraction.calls.length,
          conversations_processed: extraction.calls.length - 2,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts a conversation that failed with a typed error and extracts the rest",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* resetRecorders;

        extraction.failFirst = true;

        yield* seedConversations(3);
        yield* runMemoryBackfill(yield* payload({ phase: "conversations" }));

        const events = yield* posthog.getCapturedEvents;
        const completed = events.find(({ event }) => event === "agent_memory_backfill_completed");

        expect(extraction.calls.length).toBeGreaterThan(1);
        expect(completed?.properties).toMatchObject({
          conversations_processed: extraction.calls.length - 1,
          failed: 1,
        });
        expect(scheduled.backfills).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a defect fail the page so the job retries it",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;

        extraction.dieOnFirst = true;

        yield* seedConversations(3);

        const exit = yield* Effect.exit(
          runMemoryBackfill(yield* payload({ phase: "conversations" })),
        );

        expect(Exit.isFailure(exit)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "hops to the posts phase when the run includes posts",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;

        yield* runMemoryBackfill(yield* payload({ includePosts: true, phase: "conversations" }));

        expect(scheduled.backfills).toHaveLength(1);
        expect(scheduled.backfills[0]).toMatchObject({ cursor: null, phase: "posts" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-enqueues the next page with a cursor after a full page",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;
        yield* seedConversations(BACKFILL_CONVERSATION_PAGE);

        yield* runMemoryBackfill(yield* payload({ phase: "conversations" }));

        expect(extraction.calls).toHaveLength(BACKFILL_CONVERSATION_PAGE);
        expect(scheduled.profiles).toEqual([]);
        expect(scheduled.backfills).toHaveLength(1);
        expect(scheduled.backfills[0]).toMatchObject({
          phase: "conversations",
          progress: { conversations: BACKFILL_CONVERSATION_PAGE, failed: 0 },
          runId: RUN_ID,
        });
        expect(scheduled.backfills[0]?.cursor).not.toBeNull();
        expect(scheduled.backfills[0]?.delayMs).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules post extraction for every circle conversation across pages",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* resetRecorders;

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { orgId: REINTERSECT_ORG_ID } },
        });
        const pages = yield* runPhaseToCompletion(
          yield* payload({ includePosts: true, phase: "posts" }),
        );

        expect(pages).toBe(Math.max(1, Math.ceil(postCount / BACKFILL_POST_PAGE)));
        expect(scheduled.backfills).toHaveLength(pages - 1);
        expect(scheduled.posts).toHaveLength(postCount);
        expect(Array.dedupe(scheduled.posts)).toHaveLength(postCount);
        expect(scheduled.profiles).toEqual([`workspace:${REINTERSECT_ORG_ID}`]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
