import type { Job, Queue } from "bullmq";
import type { ScheduledJob, ScheduleJobArguments } from "#exports/services/jobScheduling";
import { Context, Effect, Layer, Option } from "effect";
import { GetQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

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
      getScheduledJobs: Effect.yieldNow().pipe(Effect.as(scheduledJobs)),
    };
  }),
);

const BackgroundJobsTestService = Layer.effect(
  BackgroundJobs,
  Effect.gen(function* () {
    const test = yield* BackgroundJobsTest;

    const scheduleJob = Effect.fn("backgroundJobs.scheduleJob.test")(function* (
      ...[jobId, request]: ScheduleJobArguments
    ) {
      const { payload, idempotencyKey, ...options } = request;
      const jobs = yield* test.getScheduledJobs;
      jobs.push({ jobId, payload, idempotencyKey, options } as ScheduledJob);
      return { id: `${jobId}-${idempotencyKey ?? "test"}` } as unknown as Job;
    });

    const finalServiceMembers = {
      getQueue: Effect.fn("backgroundJobs.getQueue.test")(function* (_jobId: string) {
        return yield* new GetQueueError({
          jobId: _jobId,
          originalError: Option.some("Test fixture does not support getQueue"),
        });
      }),
      listQueues: Effect.sync((): { jobId: string; queue: Queue }[] => []),
      scheduleJob,
    };

    const result = scheduleJob as typeof scheduleJob &
      typeof finalServiceMembers & {
        _tag: string;
      };
    result.getQueue = finalServiceMembers.getQueue;
    result.listQueues = finalServiceMembers.listQueues;
    result.scheduleJob = finalServiceMembers.scheduleJob;
    result._tag = "@reintersect/backend/backgroundJobs/BackgroundJobs";

    return result as BackgroundJobs;
  }),
);

export const BackgroundJobsTestLayer = Layer.mergeAll(
  BackgroundJobsTestLive,
  BackgroundJobsTestService.pipe(Layer.provide(BackgroundJobsTestLive)),
);
