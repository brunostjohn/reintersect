import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  RedisKeyValueStoreLayer,
  WebPages,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  seedAppConversation,
  seedAppStream,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { AddJobError } from "#exports/errors/index";
import { ExtractPostMemories } from "#jobs/extractPostMemories";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { extractPostMemoriesOnce } from "#memory/postExtraction";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { markDiscordOrigin } from "#testFixtures/discordOrigin";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const POST_ID = "memory-extraction-post";
const BUSY_POST_ID = "memory-extraction-busy-post";
const BUSY_POST_REPLIES = 151;
const REPLY_ID = "memory-extraction-post-reply";
const EVENT_ID = "memory-extraction-post-event";
const MEMORY_TEXT = "The search rewrite ships on the last Thursday of September 2026.";
const WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");
const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");
const EDITED_AT = new Date("2026-09-14T10:00:00.000Z");

const CIRCLE_WIRE_SCOPE = { kind: "circle", circleHandle: "c1" };

const modelMocks = vi.hoisted(() => ({
  calls: [] as string[],
  privacyModes: [] as boolean[],
  scope: { kind: "circle", circleHandle: "c1" } as Record<string, string>,
}));

vi.mock("#memory/model", async () => {
  const { Effect: EffectRuntime, FiberRef: FiberRefRuntime } = await import("effect");
  const { AiPrivacyMode } = await import("@reintersect/effect/services");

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
      EffectRuntime.map(FiberRefRuntime.get(AiPrivacyMode), (privacyMode) => {
        modelMocks.calls.push("initial");
        modelMocks.privacyModes.push(privacyMode);

        return {
          ...openRouterCall("initial"),
          wire: {
            memories: [
              {
                text: "The search rewrite ships on the last Thursday of September 2026.",
                kind: "decision",
                scope: modelMocks.scope,
                aboutMember: null,
                validUntil: null,
                operation: "add",
                supersedes: null,
                sources: [{ messageHandle: "s1", quote: null }],
                salience: "detail",
                entities: [],
                relations: [],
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
const rescheduledPosts: string[] = [];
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
    schedulePostExtraction: ({ postId }) =>
      Effect.sync(() => {
        rescheduledPosts.push(postId);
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
  Layer.provideMerge(WebPages.Default),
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

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("We ship the search rewrite on the last Thursday of September."),
      createdAt: WRITTEN_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite ship date"),
      updatedAt: WRITTEN_AT,
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: REPLY_ID,
      authorId: FABIA_MEMBER_ID,
      content: doc("QA needs two days before that."),
      createdAt: WRITTEN_AT,
      postId: POST_ID,
      updatedAt: WRITTEN_AT,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: { id: EVENT_ID, replyId: REPLY_ID, rootPostId: POST_ID, sortPath: "a1" },
  });
});

interface SeedAppPostOptions {
  readonly promotedByMemberId?: string;
  readonly engaged?: boolean;
  readonly createdByMemberId?: string;
}

const seedAppPost = Effect.fn("test.seedAppPost")(function* (options: SeedAppPostOptions) {
  const db = yield* PrismaService;

  const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID, name: "GitHub" });
  const postId = yield* seedAppConversation({
    teamId: ALL_HANDS_TEAM_ID,
    appStreamId,
    lastAppActivityAt: WRITTEN_AT,
  });

  yield* db.appStream.update({
    where: { id: appStreamId },
    data: { createdByMemberId: options.createdByMemberId ?? null },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: {
      content: doc("Pull request 42 opened: search rewrite ships on the last Thursday."),
      promotedAt: options.promotedByMemberId === undefined ? null : WRITTEN_AT,
      promotedByMemberId: options.promotedByMemberId ?? null,
      engagedAt: options.engaged === true ? WRITTEN_AT : null,
    },
  });

  return postId;
});

const extractedDistinctIds = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events
    .filter(({ event }) => event === "agent_memory_extracted")
    .map(({ distinctId }) => distinctId);
});

const replySortPath = (index: number) => `r${String(index).padStart(4, "0")}`;

const seedBusyPost = Effect.fn("test.seedBusyPost")(function* (count: number) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: BUSY_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("We ship the search rewrite on the last Thursday of September."),
      createdAt: WRITTEN_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite ship date"),
      updatedAt: WRITTEN_AT,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `${BUSY_POST_ID}-reply-${index}`,
      authorId: FABIA_MEMBER_ID,
      content: doc(`QA needs two days before that, take ${index}.`),
      createdAt: WRITTEN_AT,
      postId: BUSY_POST_ID,
      updatedAt: WRITTEN_AT,
    })),
  });
  yield* db.teamMessageBoardPostEvent.createMany({
    data: Array.makeBy(count, (index) => ({
      id: `${BUSY_POST_ID}-event-${index}`,
      replyId: `${BUSY_POST_ID}-reply-${index}`,
      rootPostId: BUSY_POST_ID,
      sortPath: replySortPath(index),
    })),
  });
});

describe("ExtractPostMemories", () => {
  it.effect(
    "keeps a workspace fact from a private circle in that circle without a second model call",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        modelMocks.scope = { kind: "workspace" };
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        const memories = yield* db.agentMemory.findMany({
          where: { text: MEMORY_TEXT },
          select: { scopeKey: true },
        });

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(memories).toEqual([{ scopeKey: `circle:${ALL_HANDS_TEAM_ID}` }]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            modelMocks.scope = CIRCLE_WIRE_SCOPE;
          }),
        ),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "records circle memories from the post, advances the cursor and queues the search sync",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        modelMocks.calls.length = 0;
        modelMocks.privacyModes.length = 0;
        synced.length = 0;
        refreshedScopes.length = 0;
        rescheduledPosts.length = 0;
        clarifications.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        const memories = yield* db.agentMemory.findMany({
          where: { text: MEMORY_TEXT },
          include: { provenance: true },
        });
        const cursor = yield* db.agentMemoryPostCursor.findUniqueOrThrow({
          where: { postId: POST_ID },
        });
        const events = yield* posthog.getCapturedEvents;
        const extracted = events.find(({ event }) => event === "agent_memory_extracted");

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(modelMocks.privacyModes).toEqual([false]);
        expect(memories).toHaveLength(1);
        expect(memories[0]).toMatchObject({
          scopeKind: "circle",
          scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
          kind: "decision",
          teamId: ALL_HANDS_TEAM_ID,
          aboutMemberId: null,
        });
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({ sourceKind: "post", postId: POST_ID, replyId: null }),
        ]);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(cursor.lastExtractedEventId).toBe(EVENT_ID);
        expect(synced).toEqual([memories[0]?.id]);
        expect(rescheduledPosts).toEqual([]);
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
          added: 1,
          post_id: POST_ID,
          mode: "work",
          source_kind: "post",
          trigger: "post",
          circle_scope_count: 1,
          kind_decision: 1,
          coding_conversation: false,
          window_truncated: false,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the prompt and answer out of AI traces when a reply came from Discord",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        modelMocks.privacyModes.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();
        yield* markDiscordOrigin({
          key: "memory-discord-reply",
          teamId: ALL_HANDS_TEAM_ID,
          commentId: REPLY_ID,
        });

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(modelMocks.privacyModes).toEqual([true]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "finishes bounded backfill extraction without scheduling later replies",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        rescheduledPosts.length = 0;
        yield* TestClock.setTime(EDITED_AT);
        yield* seedPost();
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "newer-reply",
            postId: POST_ID,
            authorId: FABIA_MEMBER_ID,
            content: doc("This reply arrived after the backfill started."),
            createdAt: EDITED_AT,
            updatedAt: EDITED_AT,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: { id: "newer-event", replyId: "newer-reply", rootPostId: POST_ID, sortPath: "a2" },
        });

        const result = yield* extractPostMemoriesOnce({ postId: POST_ID, cutoff: EXTRACTED_AT });
        const cursor = yield* db.agentMemoryPostCursor.findUniqueOrThrow({
          where: { postId: POST_ID },
        });
        const memories = yield* db.agentMemory.findMany({ where: { text: MEMORY_TEXT } });

        expect(result.eventsRemain).toBe(false);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(cursor.lastExtractedAt).toEqual(EXTRACTED_AT);
        expect(memories).toHaveLength(1);
        expect(rescheduledPosts).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "preserves committed backfill memories when every secondary enqueue fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* MemoryScheduling;
        const search = yield* SearchSyncScheduler;

        const attempted: string[] = [];
        const unavailable = (jobId: string) =>
          Effect.sync(() => attempted.push(jobId)).pipe(
            Effect.zipRight(Effect.fail(new AddJobError({ jobId, originalError: Option.none() }))),
          );

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();
        const result = yield* extractPostMemoriesOnce({
          postId: POST_ID,
          cutoff: EXTRACTED_AT,
        }).pipe(
          Effect.locally(MemoryFollowupsBestEffort, true),
          Effect.provideService(SearchSyncScheduler, {
            ...search,
            scheduleMemoriesSync: () => unavailable("search"),
          }),
          Effect.provideService(MemoryScheduling, {
            ...scheduling,
            scheduleProfileRefresh: () => unavailable("profile"),
            scheduleMemoryClarification: () => unavailable("clarification"),
            scheduleDerivedPostLinks: () => unavailable("links"),
          }),
        );
        const cursor = yield* db.agentMemoryPostCursor.findUniqueOrThrow({
          where: { postId: POST_ID },
        });
        const memories = yield* db.agentMemory.findMany({ where: { text: MEMORY_TEXT } });

        expect(result.counters.added).toBe(1);
        expect(result.eventsRemain).toBe(false);
        expect(memories).toHaveLength(1);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(attempted).toEqual(["search", "profile", "clarification", "links"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "still propagates secondary enqueue failure from ordinary extraction",
    () =>
      Effect.gen(function* () {
        const search = yield* SearchSyncScheduler;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();
        const result = yield* extractPostMemoriesOnce({ postId: POST_ID }).pipe(
          Effect.provideService(SearchSyncScheduler, {
            ...search,
            scheduleMemoriesSync: () =>
              Effect.fail(new AddJobError({ jobId: "search", originalError: Option.none() })),
          }),
          Effect.exit,
        );

        expect(Exit.isFailure(result)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reschedules at once while replies remain beyond the window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        rescheduledPosts.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedBusyPost(BUSY_POST_REPLIES);

        yield* ExtractPostMemories.run({ postId: BUSY_POST_ID }, Option.none());

        const cursor = yield* db.agentMemoryPostCursor.findUniqueOrThrow({
          where: { postId: BUSY_POST_ID },
        });

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(cursor.lastExtractedSortPath).not.toBe(replySortPath(BUSY_POST_REPLIES - 1));
        expect(rescheduledPosts).toEqual([BUSY_POST_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a second run while the window is unchanged",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());
        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        expect(modelMocks.calls).toEqual(["initial"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "re-extracts a reply that was edited after the first run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        yield* db.teamMessageBoardPostComment.update({
          where: { id: REPLY_ID },
          data: {
            content: doc("QA now needs four days before that."),
            editedAt: EDITED_AT,
            updatedAt: EDITED_AT,
          },
        });
        yield* TestClock.setTime(EDITED_AT);

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        const cursor = yield* db.agentMemoryPostCursor.findUniqueOrThrow({
          where: { postId: POST_ID },
        });

        expect(modelMocks.calls).toEqual(["initial", "initial"]);
        expect(cursor.lastExtractedSortPath).toBe("a1");
        expect(cursor.lastExtractedAt).toStrictEqual(EDITED_AT);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips an unpromoted app conversation before any model call",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        const postId = yield* seedAppPost({ createdByMemberId: BRUNO_MEMBER_ID });

        yield* ExtractPostMemories.run({ postId }, Option.none());

        const cursor = yield* db.agentMemoryPostCursor.findUnique({ where: { postId } });

        expect(modelMocks.calls).toEqual([]);
        expect(cursor).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a promoted app conversation on behalf of the promoter",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        const postId = yield* seedAppPost({
          promotedByMemberId: FABIA_MEMBER_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        yield* ExtractPostMemories.run({ postId }, Option.none());

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(yield* extractedDistinctIds).toEqual([FABIA_USER_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts an engaged conversation on behalf of the stream creator",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        const postId = yield* seedAppPost({ engaged: true, createdByMemberId: BRUNO_MEMBER_ID });

        yield* ExtractPostMemories.run({ postId }, Option.none());

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(yield* extractedDistinctIds).toEqual([BRUNO_USER_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts an engaged conversation without a stream creator and captures no owner analytics",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        const postId = yield* seedAppPost({ engaged: true });

        yield* ExtractPostMemories.run({ postId }, Option.none());

        expect(modelMocks.calls).toEqual(["initial"]);
        expect(yield* extractedDistinctIds).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "captures a member post's analytics on behalf of its author",
    () =>
      Effect.gen(function* () {
        modelMocks.calls.length = 0;
        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedPost();

        yield* ExtractPostMemories.run({ postId: POST_ID }, Option.none());

        expect(yield* extractedDistinctIds).toEqual([BRUNO_USER_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
