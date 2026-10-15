import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { GetQueueError } from "#exports/errors/index";
import { jobs } from "#jobsList";
import { BackgroundJobs } from "./backgroundJobs";

const TestLayer = BackgroundJobs.DefaultWithoutDependencies.pipe(Layer.provide(RedisTestLayer));

describe("BackgroundJobs", () => {
  it.effect("closes its queues without closing the shared Redis connection", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const queues = yield* BackgroundJobs.pipe(
        Effect.flatMap((backgroundJobs) => backgroundJobs.listQueues),
        Effect.provide(BackgroundJobs.DefaultWithoutDependencies),
      );

      expect(queues.every(({ queue }) => queue.closing !== undefined)).toBe(true);
      expect(yield* Effect.promise(() => redis.getConnection.ping())).toBe("PONG");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("lists one queue per registered job", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;

      const queues = yield* backgroundJobs.listQueues;

      expect([...queues.map((entry) => entry.jobId)].sort()).toEqual(
        [...jobs.map((job) => job.id)].sort(),
      );
      for (const entry of queues) {
        expect(entry.queue.name).toBe(`background-jobs#job-{${entry.jobId}}`);
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("getQueue resolves a registered job id", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;

      const queue = yield* backgroundJobs.getQueue("run-generation");

      expect(queue.name).toBe("background-jobs#job-{run-generation}");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("getQueue fails with GetQueueError for an unknown id", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobs;

      const error = yield* backgroundJobs.getQueue("not-a-registered-job").pipe(Effect.flip);

      expect(error).toBeInstanceOf(GetQueueError);
      expect(error.jobId).toBe("not-a-registered-job");
    }).pipe(Effect.provide(TestLayer)),
  );
});
