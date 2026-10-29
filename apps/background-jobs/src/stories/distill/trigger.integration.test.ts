import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { onSteersRecorded } from "#stories/edits/hooks";
import { scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { DISTILL_STORY_JOB, DistillStoryPayload, STORY_DISTILL_STEER_DELAY } from "./contract.ts";
import { steerDistillKey } from "./trigger.ts";

const TriggerTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const distillJobs = scheduledStoryJobs(DISTILL_STORY_JOB, DistillStoryPayload);

interface SeedSteersOptions {
  readonly storyId: string;
  readonly count: number;
  readonly distilled: boolean;
}

const seedSteers = ({ storyId, count, distilled }: SeedSteersOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySteer.createMany({
      data: Array.makeBy(count, (index) => ({
        id: `${storyId}-${distilled ? "old" : "new"}-${index}`,
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        kind: "edit" as const,
        memberId: FABIA_MEMBER_ID,
        beforeText: "Ship it Friday.",
        afterText: "Ship it Monday.",
        distilledAt: distilled ? new Date("2026-10-20T00:00:00.000Z") : null,
      })),
    }),
  );

describe("onSteersRecorded", () => {
  it.effect(
    "asks for a distill once a story holds 5 undistilled steers",
    () =>
      Effect.gen(function* () {
        yield* seedStory("distill-trigger");
        yield* seedSteers({ storyId: "distill-trigger", count: 4, distilled: false });
        yield* seedSteers({ storyId: "distill-trigger", count: 3, distilled: true });

        yield* onSteersRecorded({ storyId: "distill-trigger", gate: null });

        expect(yield* distillJobs).toStrictEqual([]);

        yield* Effect.flatMap(PrismaService, (db) =>
          db.storySteer.create({
            data: {
              id: "distill-trigger-fifth",
              organizationId: REINTERSECT_ORG_ID,
              storyId: "distill-trigger",
              kind: "highlight",
              instruction: "Say Acme.",
            },
          }),
        );
        yield* onSteersRecorded({ storyId: "distill-trigger", gate: null });

        expect(yield* distillJobs).toStrictEqual([
          {
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              storyId: "distill-trigger",
              trigger: "steers",
              requestedAt: 0,
            },
            idempotencyKey: steerDistillKey("distill-trigger", 0),
            delay: Duration.toMillis(STORY_DISTILL_STEER_DELAY),
          },
        ]);
      }).pipe(Effect.provide(TriggerTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for nothing while the stories kill switch is off",
    () =>
      Effect.gen(function* () {
        yield* seedStory("distill-trigger-off");
        yield* seedSteers({ storyId: "distill-trigger-off", count: 6, distilled: false });

        yield* onSteersRecorded({ storyId: "distill-trigger-off", gate: null }).pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
        );

        expect(yield* distillJobs).toStrictEqual([]);
      }).pipe(Effect.provide(TriggerTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
