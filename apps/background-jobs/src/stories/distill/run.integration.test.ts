import type { DistillStoryInput } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { storyWriterLockId } from "#stories/jobs/write";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { DISTILL_STORY_JOB, DistillStoryPayload, STORY_DISTILL_BUSY_DELAY } from "./contract.ts";
import { runStoryDistill } from "./run.ts";

const STORY_ID = "distill-run";

const payload: DistillStoryInput = {
  organizationId: REINTERSECT_ORG_ID,
  storyId: STORY_ID,
  trigger: "nightly",
  requestedAt: 0,
};

const seedSteers = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedStory(STORY_ID);
  yield* db.storySteer.createMany({
    data: Array.makeBy(6, (index) => ({
      id: `distill-run-steer-${index}`,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit" as const,
      memberId: FABIA_MEMBER_ID,
      beforeText: "Ship it Friday.",
      afterText: "Ship it Monday.",
    })),
  });
});

const undistilled = Effect.flatMap(PrismaService, (db) =>
  db.storySteer.count({ where: { storyId: STORY_ID, distilledAt: null } }),
);

const distillJobs = scheduledStoryJobs(DISTILL_STORY_JOB, DistillStoryPayload);

interface DistillWorld {
  readonly calls: () => number;
  readonly rows: Effect.Effect<ReadonlyArray<unknown>>;
  readonly collabRequests: Effect.Effect<ReadonlyArray<unknown>>;
}

const withWorld = <A, E, R>(test: (world: DistillWorld) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const memory = yield* makeStoryCollabClientMemory;
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(() => openRouterAnswer({}, 0));

    return yield* test({
      calls: () => openRouter.requests.length,
      rows: log.rows,
      collabRequests: memory.requests,
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          StorySchedulingTestLayer,
          memory.layer,
          log.layer,
          openRouter.layer,
          AiObservabilityDisabled,
          AnalyticsTestLayer,
          NotificationsTestLayer,
        ),
      ),
    );
  });

describe("runStoryDistill", () => {
  it.effect(
    "does nothing while the stories kill switch is off",
    () =>
      withWorld(({ calls, rows, collabRequests }) =>
        Effect.gen(function* () {
          yield* seedSteers;

          yield* runStoryDistill(payload).pipe(
            Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
          );

          expect(yield* undistilled).toBe(6);
          expect(calls()).toBe(0);
          expect(yield* rows).toStrictEqual([]);
          expect(yield* collabRequests).toStrictEqual([]);
          expect(yield* distillJobs).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "waits two minutes when the story's writer is busy",
    () =>
      withWorld(({ calls }) =>
        Effect.gen(function* () {
          const redis = yield* RedisClientService;

          yield* seedSteers;

          yield* Effect.scoped(
            Effect.zipRight(
              redis.synchronizedMutex(storyWriterLockId(STORY_ID)).lock,
              runStoryDistill(payload).pipe(
                Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
              ),
            ),
          );

          expect(yield* undistilled).toBe(6);
          expect(calls()).toBe(0);
          expect(yield* distillJobs).toStrictEqual([
            expect.objectContaining({
              payload,
              delay: Duration.toMillis(STORY_DISTILL_BUSY_DELAY),
            }),
          ]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
