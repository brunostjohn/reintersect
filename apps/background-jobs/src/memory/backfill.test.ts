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
import { Array, Clock, type Context, Duration, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { BACKFILL_CONVERSATION_PAGE, runMemoryBackfill } from "#memory/backfill";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";

const RUN_ID = "backfill-run-1";

const extraction = vi.hoisted(() => ({
  calls: [] as string[],
  dieOnFirst: false,
  failFirst: false,
  routings: [] as string[],
  windowChars: 400,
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
    NOTHING_EXTRACTED: { counters, windowChars: 0 },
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

        return EffectRuntime.succeed({
          counters: { ...counters, added: 1, superseded: 1 },
          windowChars: extraction.windowChars,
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
  scheduleConversationExtraction: () => Effect.void,
  rescheduleConversationExtraction: () => Effect.void,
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
  UserModelCredentialsTestLayer,
);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), SchedulingStub, UnreachedLayer);

const resetRecorders = Effect.sync(() => {
  extraction.calls.length = 0;
  extraction.dieOnFirst = false;
  extraction.failFirst = false;
  extraction.routings.length = 0;
  extraction.windowChars = 400;
  scheduled.backfills.length = 0;
  scheduled.mirrors.length = 0;
  scheduled.posts.length = 0;
  scheduled.profiles.length = 0;
});

const payload = Effect.fn("test.backfillPayload")(function* (overrides: {
  readonly includePosts?: boolean;
  readonly phase: "decisions" | "conversations" | "posts";
  readonly startedAtMs?: number;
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
      startedAtMs: overrides.startedAtMs ?? now,
      superseded: 0,
    },
    runId: RUN_ID,
    tokensSpent: 0,
  };
});

const seedConversations = Effect.fn("test.seedConversations")(function* (count: number) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `backfill-conversation-${index}`,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      messageCount: 2,
      lastMessageAt: new Date(Date.now() + index * 1000),
      title: `Backfill conversation ${index}`,
    })),
  });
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
          budget_exhausted: false,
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
    "re-enqueues the same phase with a cursor when the run is out of time",
    () =>
      Effect.gen(function* () {
        const started = yield* Clock.currentTimeMillis;

        yield* resetRecorders;
        yield* seedConversations(BACKFILL_CONVERSATION_PAGE);

        yield* runMemoryBackfill(
          yield* payload({
            phase: "conversations",
            startedAtMs: started - Duration.toMillis(Duration.minutes(31)),
          }),
        );

        expect(extraction.calls).toHaveLength(BACKFILL_CONVERSATION_PAGE);
        expect(scheduled.backfills).toHaveLength(1);
        expect(scheduled.backfills[0]).toMatchObject({
          delayMs: 60_000,
          phase: "conversations",
          tokensSpent: BACKFILL_CONVERSATION_PAGE * 100,
        });
        expect(scheduled.backfills[0]?.cursor).not.toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops the run once the input token budget is spent",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* resetRecorders;
        extraction.windowChars = 20_000_000;

        yield* runMemoryBackfill(yield* payload({ includePosts: true, phase: "conversations" }));

        const events = yield* posthog.getCapturedEvents;
        const completed = events.find(({ event }) => event === "agent_memory_backfill_completed");

        expect(scheduled.backfills).toEqual([]);
        expect(completed?.properties).toMatchObject({ budget_exhausted: true });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules post extraction for every circle conversation in the workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* resetRecorders;

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { orgId: REINTERSECT_ORG_ID } },
        });

        yield* runMemoryBackfill(yield* payload({ includePosts: true, phase: "posts" }));

        expect(scheduled.posts.length).toBe(postCount);
        expect(scheduled.backfills).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
