import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { GetQueueError } from "#exports/errors/index";
import { MirrorDecisionMemory } from "#jobs/mirrorDecisionMemory";
import { mirrorDecisionMemory } from "#memory/decisionMirror";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const POST_ID = "memory-mirror-post";
const FIRST_DECISION_ID = "memory-mirror-decision-1";
const SECOND_DECISION_ID = "memory-mirror-decision-2";
const STALE_DECISION_ID = "memory-mirror-decision-stale";

const synced: string[] = [];
const syncBatches: ReadonlyArray<string>[] = [];
const refreshedScopes: string[] = [];

const StubsLayer = Layer.mergeAll(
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
        syncBatches.push(memoryIds);
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleProfileRefresh: ({ scopeKey }) =>
      Effect.sync(() => {
        refreshedScopes.push(scopeKey);
      }),
  }),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, StubsLayer),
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
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("How long should the digest window be?"),
      content: doc("We keep arguing about digest windows."),
    },
  });
});

interface SeedDecisionOptions {
  readonly decisionId: string;
  readonly summaryText: string;
  readonly titleText: string;
}

const seedDecision = Effect.fn("test.seedDecision")(function* ({
  decisionId,
  summaryText,
  titleText,
}: SeedDecisionOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${decisionId}-run`, postId: POST_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId: POST_ID,
      sourceRunId: `${decisionId}-run`,
      titleText,
      summaryText,
      document: doc(summaryText),
      resolvedById: BRUNO_MEMBER_ID,
    },
  });
});

const makeCurrent = Effect.fn("test.makeCurrent")(function* (decisionId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: POST_ID },
    data: { currentDecisionId: decisionId },
  });
});

const circleMemories = Effect.fn("test.circleMemories")(function* () {
  const db = yield* PrismaService;

  return yield* db.agentMemory.findMany({
    where: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      kind: "decision",
    },
    select: { id: true, text: true, supersededAt: true, supersededById: true },
    orderBy: { createdAt: "asc" },
  });
});

describe("MirrorDecisionMemory", () => {
  it.effect("returns committed mirror counts when Central followup queues are unavailable", () =>
    Effect.gen(function* () {
      const search = yield* SearchSyncScheduler;
      const scheduling = yield* MemoryScheduling;

      const attempted: string[] = [];
      const unavailable = (jobId: string) =>
        Effect.sync(() => attempted.push(jobId)).pipe(
          Effect.zipRight(Effect.fail(new GetQueueError({ jobId, originalError: Option.none() }))),
        );

      yield* seedPost();
      yield* seedDecision({
        decisionId: FIRST_DECISION_ID,
        titleText: "Weekly digest",
        summaryText: "Send the digest weekly.",
      });
      yield* makeCurrent(FIRST_DECISION_ID);
      const result = yield* mirrorDecisionMemory({
        decisionId: FIRST_DECISION_ID,
        postId: POST_ID,
      }).pipe(
        Effect.locally(MemoryFollowupsBestEffort, true),
        Effect.provideService(SearchSyncScheduler, {
          ...search,
          scheduleMemoriesSync: () => unavailable("search"),
        }),
        Effect.provideService(MemoryScheduling, {
          ...scheduling,
          scheduleProfileRefresh: () => unavailable("profile"),
        }),
      );
      const memories = yield* circleMemories();

      expect(result).toMatchObject({ status: "succeeded", metrics: { added: 1 } });
      expect(memories).toHaveLength(1);
      expect(attempted).toEqual(["search", "profile"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "mirrors, supersedes and then leaves an unchanged decision alone",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        synced.length = 0;
        syncBatches.length = 0;
        refreshedScopes.length = 0;
        yield* seedPost();
        yield* seedDecision({
          decisionId: FIRST_DECISION_ID,
          summaryText: "Circles over ten digest new conversations on four hour windows.",
          titleText: "Digest windows are four hours",
        });
        yield* makeCurrent(FIRST_DECISION_ID);
        yield* MirrorDecisionMemory.run(
          { decisionId: FIRST_DECISION_ID, postId: POST_ID },
          Option.none(),
        );

        const afterAdd = yield* circleMemories();

        expect(afterAdd).toHaveLength(1);
        expect(afterAdd[0]?.text).toBe(
          "Digest windows are four hours. Circles over ten digest new conversations on four hour windows.",
        );
        expect(syncBatches).toEqual([[afterAdd[0]?.id]]);
        expect(synced).toEqual([]);
        expect(refreshedScopes).toEqual([`circle:${ALL_HANDS_TEAM_ID}`]);

        yield* MirrorDecisionMemory.run(
          { decisionId: FIRST_DECISION_ID, postId: POST_ID },
          Option.none(),
        );

        const afterUnchanged = yield* circleMemories();

        expect(afterUnchanged).toHaveLength(1);
        expect(syncBatches.flat()).toHaveLength(1);

        syncBatches.length = 0;
        yield* seedDecision({
          decisionId: SECOND_DECISION_ID,
          summaryText: "Every circle digests new conversations on two hour windows.",
          titleText: "Digest windows drop to two hours",
        });
        yield* makeCurrent(SECOND_DECISION_ID);
        yield* MirrorDecisionMemory.run(
          { decisionId: SECOND_DECISION_ID, postId: POST_ID },
          Option.none(),
        );

        const afterSupersede = yield* circleMemories();
        const events = yield* posthog.getCapturedEvents;
        const mirrored = events.filter(
          ({ event }) => event === "agent_memory_mirrored_from_decision",
        );

        expect(afterSupersede).toHaveLength(2);
        expect(afterSupersede[0]?.supersededById).toBe(afterSupersede[1]?.id);
        expect(syncBatches).toEqual([[afterSupersede[1]?.id, afterSupersede[0]?.id]]);
        expect(synced).toEqual([]);
        expect(mirrored).toHaveLength(3);
        expect(mirrored[0]?.properties).toMatchObject({
          added: 1,
          decision_id: FIRST_DECISION_ID,
          post_id: POST_ID,
          superseded: 0,
          target_circle_id: ALL_HANDS_TEAM_ID,
        });
        expect(mirrored[1]?.properties).toMatchObject({
          added: 0,
          skipped_duplicate: 1,
          superseded: 0,
        });
        expect(mirrored[2]?.properties).toMatchObject({
          added: 1,
          decision_id: SECOND_DECISION_ID,
          superseded: 1,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a decision the post no longer points at",
    () =>
      Effect.gen(function* () {
        synced.length = 0;
        syncBatches.length = 0;
        refreshedScopes.length = 0;
        yield* seedPost();
        yield* seedDecision({
          decisionId: STALE_DECISION_ID,
          summaryText: "The circle keeps the old window.",
          titleText: "Nothing changes",
        });
        yield* MirrorDecisionMemory.run(
          { decisionId: STALE_DECISION_ID, postId: POST_ID },
          Option.none(),
        );

        const memories = yield* circleMemories();

        expect(memories).toEqual([]);
        expect(syncBatches).toEqual([]);
        expect(synced).toEqual([]);
        expect(refreshedScopes).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
