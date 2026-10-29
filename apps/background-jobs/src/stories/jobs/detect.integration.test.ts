import type { OpenRouterRequest } from "#stories/task/testFixtures";
import type { StoryThemeJudgeCluster } from "#stories/themes/judgeSchemas";
import type { StoryDetectionTrigger } from "#stories/themes/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pairStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { AiObservabilityDisabled, AnalyticsService } from "@reintersect/effect/services";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Order, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { tiltedVector } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { STORY_BACKFILL_MARKER_FEED } from "#stories/sweep/types";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { conversationUnitKey, STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { WRITE_STORY_JOB, WriteStoryPayload } from "./contract.ts";
import { detectStoryRoom } from "./detect.ts";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "./testFixtures.ts";

const NOW = new Date("2026-10-24T03:00:00.000Z");

const STARTED = new Date("2026-10-05T09:00:00.000Z");

const LATER = new Date("2026-10-14T09:00:00.000Z");

const JUDGED = new Date("2026-10-23T03:00:00.000Z");

const DetectJobTestLayer = Layer.merge(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const axis = (index: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (position) => (position === index ? 1 : 0));

interface UnitSeedOptions {
  readonly vector: ReadonlyArray<number>;
  readonly count: number;
  readonly judgedAt?: Date;
}

const seedWorkspaceUnits = ({ vector, count, judgedAt }: UnitSeedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const postIds = yield* Effect.all(
      Array.makeBy(count, () => seedConversation(ALL_HANDS_TEAM_ID)),
    );

    yield* db.storyUnit.createMany({
      data: Array.map(postIds, (postId) => ({
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation" as const,
        sourceKey: conversationUnitKey(postId),
        sourceId: postId,
        gateKey: STORY_UNGATED_KEY,
        roomKey: STORY_UNIT_WORKSPACE_ROOM,
        eligible: true,
        textHash: `hash-${postId}`,
        embedding: [...vector],
        embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
        startedAt: STARTED,
        lastActivityAt: LATER,
        participantIds: [BRUNO_MEMBER_ID],
        ...(judgedAt === undefined
          ? {}
          : { verdict: "oneOff" as const, verdictUnitCount: 4, judgedAt }),
      })),
    });

    return Array.map(postIds, conversationUnitKey);
  });

interface StorySeedOptions {
  readonly title: string;
  readonly centroid: ReadonlyArray<number>;
  readonly teamId?: string;
}

const seedStory = ({ title, centroid, teamId }: StorySeedOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: teamId === undefined ? "workspace" : "circle",
        audienceTeamId: teamId ?? null,
        title,
        createdByKind: "agent",
        themeProfile: { create: { centroid: [...centroid], unitCount: 2 } },
      },
      select: { id: true },
    }),
  );

const judged = (patch: Partial<StoryThemeJudgeCluster>) => ({
  cluster: "c1",
  verdict: "new_story" as const,
  story: null,
  title: "Digest windows",
  emoji: "📬",
  longRunning: 0.8,
  confidence: 0.9,
  outliers: [],
  splitInto: [],
  reason: "The same work across two weeks.",
  ...patch,
});

const isSameRunCheck = (request: OpenRouterRequest) =>
  JSON.stringify(request.messages).includes("<creations>");

const isAssignJudge = (request: OpenRouterRequest) =>
  JSON.stringify(request.messages).includes("<activity>");

const requestKind = (request: OpenRouterRequest) => {
  if (isSameRunCheck(request)) return "sameRun";
  if (isAssignJudge(request)) return "assign";

  return "theme";
};

const NO_DUPLICATES = { groups: [] };

interface AssignVerdict {
  readonly story: string;
  readonly confidence: number;
  readonly reason: string;
}

const makeHarness = (answer: ReturnType<typeof judged>, assign?: AssignVerdict) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const collab = yield* makeStoryCollabClientMemory;
    const openRouter = scriptedOpenRouter((request) => {
      if (isSameRunCheck(request)) return openRouterAnswer(NO_DUPLICATES, 0.1);
      if (assign !== undefined && isAssignJudge(request)) return openRouterAnswer(assign, 0.1);

      return openRouterAnswer({ clusters: [answer], mergeHints: [] }, 0.1);
    });
    const analytics = Layer.succeed(AnalyticsService, {
      forAgent: () => ({ capture: () => Effect.void }),
    } as never);

    return {
      collab,
      requests: openRouter.requests,
      layer: Layer.mergeAll(
        log.layer,
        collab.layer,
        openRouter.layer,
        analytics,
        AiObservabilityDisabled,
      ),
    };
  });

type Harness = Effect.Effect.Success<ReturnType<typeof makeHarness>>;

const detectWorkspace = (harness: Harness, trigger: StoryDetectionTrigger = "pool") =>
  detectStoryRoom({
    organizationId: REINTERSECT_ORG_ID,
    roomKey: STORY_UNIT_WORKSPACE_ROOM,
    trigger,
  }).pipe(
    Effect.provide(harness.layer),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

const seedBackfilled = Effect.flatMap(PrismaService, (db) =>
  db.storyUnitCursor.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      feed: STORY_BACKFILL_MARKER_FEED,
      cursor: { at: NOW.getTime() },
    },
  }),
);

const agentStoryCount = Effect.flatMap(PrismaService, (db) =>
  db.story.count({ where: { organizationId: REINTERSECT_ORG_ID, createdByKind: "agent" } }),
);

const sourcesOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.findMany({
      where: { storyId, state: "active" },
      select: { sourceKey: true, assignedRule: true },
    }),
  );

const writeWindows = Effect.map(scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload), (jobs) =>
  Array.dedupe(Array.map(jobs, ({ payload }) => payload.storyId)),
);

describe("detectStoryRoom", () => {
  it.effect(
    "re-scores the room's pooled units against the stories a run created, and only those",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedBackfilled;

        const clustered = yield* seedWorkspaceUnits({ vector: axis(0), count: 3 });
        const [stamped] = yield* seedWorkspaceUnits({
          vector: tiltedVector(0.85),
          count: 1,
          judgedAt: JUDGED,
        });
        const [elsewhere] = yield* seedWorkspaceUnits({ vector: axis(5), count: 1 });
        const older = yield* seedStory({ title: "Office move", centroid: axis(5) });
        const harness = yield* makeHarness(judged({}), {
          story: "s1",
          confidence: 0.9,
          reason: "Same digest windows work.",
        });

        yield* detectWorkspace(harness);

        const created = yield* db.story.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Digest windows" },
          select: { id: true },
        });
        const placed = yield* sourcesOf(created.id);
        const unplaced = yield* db.storySource.count({ where: { sourceKey: elsewhere } });

        expect(Array.map(harness.requests, requestKind)).toStrictEqual([
          "theme",
          "sameRun",
          "assign",
        ]);
        expect(
          Array.map(
            Array.filter(placed, ({ sourceKey }) => !Array.contains(clustered, sourceKey)),
            ({ sourceKey, assignedRule }) => ({ sourceKey, assignedRule }),
          ),
        ).toStrictEqual([{ sourceKey: stamped, assignedRule: "judge" }]);
        expect(placed).toHaveLength(4);
        expect(unplaced).toBe(0);
        expect(yield* sourcesOf(older.id)).toStrictEqual([]);
        expect(yield* writeWindows).toStrictEqual([created.id]);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "re-votes a pooled DM from a private room into the workspace story a run created",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedBackfilled;
        yield* seedWorkspaceUnits({ vector: axis(0), count: 4 });

        const gate = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
        const [pairA, pairB] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);
        const nearDm = `dm:${pairA}:${pairB}:near-window`;
        const farDm = `dm:${pairA}:${pairB}:far-window`;

        yield* db.storyUnit.createMany({
          data: Array.map(
            [
              { sourceKey: nearDm, sourceId: "near-window", vector: axis(0) },
              { sourceKey: farDm, sourceId: "far-window", vector: axis(7) },
            ],
            ({ sourceKey, sourceId, vector }) => ({
              organizationId: REINTERSECT_ORG_ID,
              kind: "dmWindow" as const,
              sourceKey,
              sourceId,
              gateKey: gate,
              roomKey: gate,
              eligible: true,
              textHash: `hash-${sourceKey}`,
              embedding: [...vector],
              embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
              startedAt: STARTED,
              lastActivityAt: LATER,
              participantIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
            }),
          ),
        });

        const harness = yield* makeHarness(judged({}));

        yield* detectWorkspace(harness);

        const created = yield* db.story.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Digest windows" },
          select: { id: true },
        });
        const joined = yield* db.storySource.findMany({
          where: { sourceKey: { in: [nearDm, farDm] } },
          select: { storyId: true, sourceKey: true, assignedRule: true, gateKind: true },
        });

        expect(harness.requests).toHaveLength(1);
        expect(joined).toStrictEqual([
          { storyId: created.id, sourceKey: nearDm, assignedRule: "similar", gateKind: "pair" },
        ]);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the pool alone when the run created no story",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedBackfilled;
        yield* seedWorkspaceUnits({ vector: axis(0), count: 3 });
        yield* seedWorkspaceUnits({ vector: tiltedVector(0.85), count: 1, judgedAt: JUDGED });

        const harness = yield* makeHarness(
          judged({ verdict: "one_off", title: null, emoji: null }),
        );

        yield* detectWorkspace(harness);

        const placements = yield* Effect.flatMap(PrismaService, (db) =>
          db.storySource.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        );

        expect(placements).toBe(0);
        expect(yield* writeWindows).toStrictEqual([]);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "checks private rooms for promotion again once a workspace run created a story",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedBackfilled;
        yield* seedAccessWorld;
        yield* seedWorkspaceUnits({ vector: axis(3), count: 3 });

        const workspace = yield* seedStory({ title: "Product positioning", centroid: axis(0) });
        const circle = yield* seedStory({
          title: "Reintersect positioning",
          centroid: axis(0),
          teamId: PRIVATE_CIRCLE_ID,
        });
        const harness = yield* makeHarness(judged({ title: "Office move", emoji: "📦" }));

        yield* Effect.forEach(
          [
            { storyId: workspace.id, title: "Product positioning" },
            { storyId: circle.id, title: "Reintersect positioning" },
          ],
          ({ storyId, title }) =>
            harness.collab.seed({
              storyId,
              doc: storyDocJson(title, paragraph("p1", text("Where it stands"))),
            }),
        );

        yield* detectWorkspace(harness);

        const merged = yield* db.story.findUniqueOrThrow({
          where: { id: circle.id },
          select: { mergedIntoStoryId: true },
        });
        const created = yield* db.story.count({
          where: { organizationId: REINTERSECT_ORG_ID, title: "Office move" },
        });

        expect(created).toBe(1);
        expect(merged.mergedIntoStoryId).toBe(workspace.id);
        expect(yield* writeWindows).toContain(workspace.id);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "doesn't re-check promotion when the workspace run created nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedBackfilled;
        yield* seedAccessWorld;
        yield* seedWorkspaceUnits({ vector: axis(3), count: 3 });
        yield* seedStory({ title: "Product positioning", centroid: axis(0) });

        const circle = yield* seedStory({
          title: "Reintersect positioning",
          centroid: axis(0),
          teamId: PRIVATE_CIRCLE_ID,
        });
        const harness = yield* makeHarness(
          judged({ verdict: "one_off", title: null, emoji: null }),
        );

        yield* detectWorkspace(harness);

        const merged = yield* db.story.findUniqueOrThrow({
          where: { id: circle.id },
          select: { mergedIntoStoryId: true },
        });

        expect(merged.mergedIntoStoryId).toBeNull();
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "waits for the workspace's first sweep before detecting on pool growth",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedWorkspaceUnits({ vector: axis(0), count: 3 });

        const harness = yield* makeHarness(judged({}));

        yield* detectWorkspace(harness);

        expect(harness.requests).toHaveLength(0);
        expect(yield* agentStoryCount).toBe(0);
        expect(yield* writeWindows).toStrictEqual([]);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "detects when the first sweep's finish asks, before its marker is stored",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedWorkspaceUnits({ vector: axis(0), count: 3 });

        const harness = yield* makeHarness(judged({}));

        yield* detectWorkspace(harness, "backfill");

        expect(harness.requests).toHaveLength(1);
        expect(yield* agentStoryCount).toBe(1);
      }).pipe(Effect.provide(DetectJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
