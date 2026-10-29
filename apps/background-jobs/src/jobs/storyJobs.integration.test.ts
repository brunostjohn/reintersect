import type { OpenRouterRequest } from "#stories/task/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ASSIGN_AT,
  ASSIGN_LATER,
  ASSIGN_TEST_TIMEOUT,
  seedUnits,
} from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload } from "#stories/jobs/contract";
import { addPoolGrowth, addRejudge, readRejudge } from "#stories/jobs/pool";
import {
  StoryEmbeddingsTestLayer,
  StorySchedulingTestLayer,
  scheduledStoryJobs,
} from "#stories/jobs/testFixtures";
import { STORY_BACKFILL_MARKER_FEED } from "#stories/sweep/types";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import { AssignStoryUnits } from "./assignStoryUnits.ts";
import { DetectStoryThemes } from "./detectStoryThemes.ts";
import { SweepStoryUnits } from "./sweepStoryUnits.ts";

const StoryJobsTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
  StoryEmbeddingsTestLayer,
);

const PRIVATE_A = "circle:story-jobs-private-a";

const PRIVATE_B = "circle:story-jobs-private-b";

const withStoryModels = <A, E, R>(
  body: (requests: ReadonlyArray<OpenRouterRequest>) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const collab = yield* makeStoryCollabClientMemory;

    const openRouter = scriptedOpenRouter(() =>
      openRouterAnswer({ clusters: [], mergeHints: [] }, 0),
    );

    return yield* body(openRouter.requests).pipe(
      Effect.provide(Layer.mergeAll(log.layer, collab.layer, openRouter.layer)),
    );
  });

const storiesJobs = (enabled: boolean) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map([["STORIES_JOBS", enabled ? "true" : "false"]])),
  );

const detections = Effect.map(
  scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload),
  (jobs) => Array.map(jobs, ({ payload }) => payload),
);

const seedBackfilled = Effect.flatMap(PrismaService, (db) =>
  db.storyUnitCursor.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      feed: STORY_BACKFILL_MARKER_FEED,
      cursor: { at: ASSIGN_AT.getTime() },
    },
  }),
);

const seedRooms = seedUnits([
  { sourceKey: "conv:story-jobs-workspace", sourceId: "story-jobs-workspace" },
  { sourceKey: "conv:story-jobs-b", sourceId: "story-jobs-b", roomKey: PRIVATE_B },
  { sourceKey: "conv:story-jobs-a", sourceId: "story-jobs-a", roomKey: PRIVATE_A },
  {
    sourceKey: "conv:story-jobs-quiet",
    sourceId: "story-jobs-quiet",
    roomKey: "circle:story-jobs-quiet",
    eligible: false,
  },
]);

describe("story jobs", () => {
  it.effect(
    "do nothing while the stories kill switch is off",
    () =>
      withStoryModels((requests) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const scheduled = yield* BackgroundJobsTest;

          yield* seedRooms;
          yield* seedConversation(ALL_HANDS_TEAM_ID);
          yield* TestClock.setTime(ASSIGN_LATER.getTime());

          yield* Effect.all([
            SweepStoryUnits.run({}, Option.none()),
            SweepStoryUnits.run({ organizationId: REINTERSECT_ORG_ID }, Option.none()),
            AssignStoryUnits.run(
              {
                organizationId: REINTERSECT_ORG_ID,
                roomKey: STORY_UNIT_WORKSPACE_ROOM,
                unitKeys: ["conv:story-jobs-workspace"],
              },
              Option.none(),
            ),
            DetectStoryThemes.run({ trigger: "nightly" }, Option.none()),
            DetectStoryThemes.run(
              {
                organizationId: REINTERSECT_ORG_ID,
                roomKey: STORY_UNIT_WORKSPACE_ROOM,
                trigger: "nightly",
              },
              Option.none(),
            ),
          ]).pipe(storiesJobs(false));

          const cursors = yield* db.storyUnitCursor.count({
            where: { organizationId: REINTERSECT_ORG_ID },
          });

          expect(yield* scheduled.getScheduledJobs).toStrictEqual([]);
          expect(cursors).toBe(0);
          expect(requests).toStrictEqual([]);
        }),
      ).pipe(Effect.provide(StoryJobsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "detects the workspace room first and chains private rooms after its nightly run",
    () =>
      withStoryModels(() =>
        Effect.gen(function* () {
          yield* seedRooms;
          yield* TestClock.setTime(ASSIGN_LATER.getTime());

          yield* DetectStoryThemes.run({ trigger: "nightly" }, Option.none()).pipe(
            storiesJobs(true),
          );

          const fannedOut = yield* detections;

          yield* DetectStoryThemes.run(
            {
              organizationId: REINTERSECT_ORG_ID,
              roomKey: STORY_UNIT_WORKSPACE_ROOM,
              trigger: "nightly",
            },
            Option.none(),
          ).pipe(storiesJobs(true));

          const chained = Array.drop(yield* detections, fannedOut.length);

          yield* Effect.all([
            DetectStoryThemes.run(
              { organizationId: REINTERSECT_ORG_ID, roomKey: PRIVATE_A, trigger: "nightly" },
              Option.none(),
            ),
            DetectStoryThemes.run(
              {
                organizationId: REINTERSECT_ORG_ID,
                roomKey: STORY_UNIT_WORKSPACE_ROOM,
                trigger: "pool",
              },
              Option.none(),
            ),
          ]).pipe(storiesJobs(true));

          const settled = yield* detections;

          expect(fannedOut).toStrictEqual([
            {
              organizationId: REINTERSECT_ORG_ID,
              roomKey: STORY_UNIT_WORKSPACE_ROOM,
              trigger: "nightly",
            },
          ]);
          expect(chained).toStrictEqual([
            { organizationId: REINTERSECT_ORG_ID, roomKey: PRIVATE_A, trigger: "nightly" },
            { organizationId: REINTERSECT_ORG_ID, roomKey: PRIVATE_B, trigger: "nightly" },
          ]);
          expect(settled).toHaveLength(fannedOut.length + chained.length);
        }),
      ).pipe(Effect.provide(StoryJobsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "consumes the room's re-judge set and restarts its pool count when detection runs",
    () =>
      withStoryModels(() =>
        Effect.gen(function* () {
          const room = { organizationId: REINTERSECT_ORG_ID, roomKey: STORY_UNIT_WORKSPACE_ROOM };

          yield* seedRooms;
          yield* seedBackfilled;
          yield* TestClock.setTime(ASSIGN_AT.getTime());
          yield* addRejudge({ ...room, unitKeys: ["conv:story-jobs-workspace"] });
          yield* addPoolGrowth({ ...room, count: 2 });
          yield* DetectStoryThemes.run({ ...room, trigger: "pool" }, Option.none()).pipe(
            storiesJobs(true),
          );

          expect(yield* readRejudge(room)).toStrictEqual([]);
          expect(yield* addPoolGrowth({ ...room, count: 1 })).toBe(1);
        }),
      ).pipe(Effect.provide(StoryJobsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "chains private rooms after the workspace run the first sweep's finish asks for",
    () =>
      withStoryModels(() =>
        Effect.gen(function* () {
          yield* seedRooms;
          yield* TestClock.setTime(ASSIGN_LATER.getTime());

          yield* DetectStoryThemes.run(
            {
              organizationId: REINTERSECT_ORG_ID,
              roomKey: STORY_UNIT_WORKSPACE_ROOM,
              trigger: "backfill",
            },
            Option.none(),
          ).pipe(storiesJobs(true));

          expect(yield* detections).toStrictEqual([
            { organizationId: REINTERSECT_ORG_ID, roomKey: PRIVATE_A, trigger: "backfill" },
            { organizationId: REINTERSECT_ORG_ID, roomKey: PRIVATE_B, trigger: "backfill" },
          ]);
        }),
      ).pipe(Effect.provide(StoryJobsTestLayer)),
    ASSIGN_TEST_TIMEOUT,
  );
});
