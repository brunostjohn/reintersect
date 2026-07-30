import type { Job, JobsOptions } from "bullmq";
import type { Schema } from "effect";
import type { JobIds, jobs } from "#jobsList";
import { Context, Effect, Layer, Option } from "effect";
import { GetQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/index";

interface ScheduledJob {
  jobId: JobIds;
  payload: Schema.Struct.Type<(typeof jobs)[number]["payload"]["fields"]>;
  idempotencyKey?: string;
  options: JobsOptions;
}

export class BackgroundJobsTest extends Context.Tag(
  "@reintersect/effect/testFixtures/backgroundJobs",
)<
  BackgroundJobsTest,
  {
    getScheduledJobs: Effect.Effect<ScheduledJob[]>;
  }
>() {}

const BackgroundJobsTestLive = Layer.effect(
  BackgroundJobsTest,
  Effect.sync(() => {
    const scheduledJobs = [] as ScheduledJob[];

    return {
      getScheduledJobs: Effect.succeed(scheduledJobs),
    };
  }),
);

const BackgroundJobsTestService = Layer.effect(
  BackgroundJobs,
  Effect.gen(function* () {
    const test = yield* BackgroundJobsTest;

    const scheduleJob = Effect.fn("backgroundJobs.scheduleJob.test")(function* (
      jobId: JobIds,
      {
        payload,
        idempotencyKey,
        ...options
      }: {
        payload: Schema.Struct.Type<(typeof jobs)[number]["payload"]["fields"]>;
        idempotencyKey?: string;
      } & JobsOptions,
    ) {
      const jobs = yield* test.getScheduledJobs;
      jobs.push({ jobId, payload, idempotencyKey, options });
      return { id: `${jobId}-${idempotencyKey ?? "test"}` } as unknown as Job;
    });

    const finalServiceMembers = {
      getQueue: Effect.fn("backgroundJobs.getQueue.test")(function* (_jobId: string) {
        return yield* Effect.fail(
          new GetQueueError({
            jobId: _jobId,
            originalError: Option.some("Test fixture does not support getQueue"),
          }),
        );
      }),
      scheduleJob,
    };

    const result = scheduleJob as any;
    result.getQueue = finalServiceMembers.getQueue;
    result.scheduleJob = finalServiceMembers.scheduleJob;
    result._tag = "@reintersect/backend/backgroundJobs/BackgroundJobs";

    return result as BackgroundJobs;
  }),
);

export const BackgroundJobsTestLayer = Layer.mergeAll(
  BackgroundJobsTestLive,
  BackgroundJobsTestService.pipe(Layer.provide(BackgroundJobsTestLive)),
);
