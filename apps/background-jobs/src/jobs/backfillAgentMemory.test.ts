import type { ScheduleBackfillOptions } from "#memory/scheduling";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Clock, type Context, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { BackfillAgentMemory } from "#jobs/backfillAgentMemory";
import { BACKFILL_POST_PAGE } from "#memory/backfill";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const RUN_ID = "backfill-job-run";
const POST_ID = "backfill-job-post";
const DECISION_ID = "backfill-job-decision";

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
    extractConversationMemoriesOnce: () => EffectRuntime.succeed({ counters, eventsRemain: false }),
  };
});

const scheduled = {
  backfills: [] as ScheduleBackfillOptions[],
  mirrors: [] as string[],
  posts: [] as string[],
};

const SchedulingStub = Layer.succeed(MemoryScheduling, {
  ...memorySchedulingNoop,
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

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const resetRecorders = Effect.sync(() => {
  scheduled.backfills.length = 0;
  scheduled.mirrors.length = 0;
  scheduled.posts.length = 0;
});

const seedPublishedDecision = Effect.fn("test.seedPublishedDecision")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("We keep arguing about digest windows."),
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("How long should the digest window be?"),
    },
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${DECISION_ID}-run`, postId: POST_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: DECISION_ID,
      postId: POST_ID,
      sourceRunId: `${DECISION_ID}-run`,
      titleText: "Digest windows stay at six hours",
      summaryText: "The team keeps the six hour digest window until the next pricing review.",
      document: doc("The team keeps the six hour digest window."),
      resolvedById: BRUNO_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: POST_ID },
    data: { currentDecisionId: DECISION_ID },
  });
});

const payloadFor = Effect.fn("test.backfillJobPayload")(function* (
  phase: "decisions" | "conversations" | "posts",
) {
  const now = yield* Clock.currentTimeMillis;

  return {
    cursor: null,
    includePosts: true,
    organizationId: REINTERSECT_ORG_ID,
    phase,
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

describe("BackfillAgentMemory", () => {
  it.effect(
    "mirrors published decisions and hands the run to the conversations phase",
    () =>
      Effect.gen(function* () {
        yield* resetRecorders;
        yield* seedPublishedDecision();

        yield* BackfillAgentMemory.run(yield* payloadFor("decisions"), Option.none());

        expect(scheduled.mirrors).toEqual([DECISION_ID]);
        expect(scheduled.backfills).toHaveLength(1);
        expect(scheduled.backfills[0]).toMatchObject({
          cursor: null,
          phase: "conversations",
          runId: RUN_ID,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "queues one page of circle conversation extraction during the posts phase",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* resetRecorders;

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { orgId: REINTERSECT_ORG_ID } },
        });

        yield* BackfillAgentMemory.run(yield* payloadFor("posts"), Option.none());

        expect(scheduled.posts).toHaveLength(Math.min(postCount, BACKFILL_POST_PAGE));
        expect(scheduled.backfills).toHaveLength(postCount > BACKFILL_POST_PAGE ? 1 : 0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
