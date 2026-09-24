import type { CronJobEntry } from "@reintersect/background-jobs";
import { HttpApiBuilder } from "@effect/platform";
import { BackgroundJobs, enqueueCronRun, scheduledCrons } from "@reintersect/background-jobs";
import { Array, Clock, Cron, Effect, Option, pipe } from "effect";
import { DevCronNotFoundError, DevCronOperationError, DevCronsApi } from "#devApi";
import { lastCronRun } from "./devCrons.utils";

const LAST_RUN_SCAN_SIZE = 25;

const missingQueue = (jobId: string) =>
  new DevCronOperationError({ message: `No queue registered for ${jobId}` });

interface SummarizeCronOptions {
  entry: CronJobEntry;
  now: number;
}

const summarizeCron = Effect.fn("devCrons.summarizeCron")(function* ({
  entry,
  now,
}: SummarizeCronOptions) {
  const backgroundJobs = yield* BackgroundJobs;

  const queue = yield* backgroundJobs
    .getQueue(entry.jobId)
    .pipe(Effect.catchTag("GetQueueError", () => missingQueue(entry.jobId)));
  const [schedulers, completed, failed] = yield* Effect.tryPromise({
    try: () =>
      Promise.all([
        queue.getJobSchedulers(),
        queue.getJobs(["completed"], 0, LAST_RUN_SCAN_SIZE - 1),
        queue.getJobs(["failed"], 0, LAST_RUN_SCAN_SIZE - 1),
      ]),
    catch: (error) => new DevCronOperationError({ message: String(error) }),
  });

  const scheduler = Array.findFirst(schedulers, ({ key }) => key === entry.schedulerId);

  return {
    schedulerId: entry.schedulerId,
    jobId: entry.jobId,
    pattern: entry.schedule.pattern,
    timeZone: entry.schedule.timeZone,
    nextRunAt: scheduler.pipe(
      Option.flatMapNullable(({ next }) => next),
      Option.getOrElse(() => Cron.next(entry.schedule.cron, now).getTime()),
    ),
    hasScheduler: Option.isSome(scheduler),
    lastRun: lastCronRun({ completed, failed, schedulerId: entry.schedulerId }),
  };
});

export const DevCronsApiLive = HttpApiBuilder.group(DevCronsApi, "DevCrons", (handlers) =>
  handlers
    .handle(
      "listCrons",
      Effect.fn("devCrons.listCrons")(function* () {
        const now = yield* Clock.currentTimeMillis;

        return yield* Effect.forEach(scheduledCrons, (entry) => summarizeCron({ entry, now }), {
          concurrency: 8,
        });
      }),
    )
    .handle(
      "runCron",
      Effect.fn("devCrons.runCron")(function* ({ path: { schedulerId } }) {
        const entry = yield* pipe(
          scheduledCrons,
          Array.findFirst((cron) => cron.schedulerId === schedulerId),
          Effect.mapError(() => new DevCronNotFoundError({ schedulerId })),
        );

        const job = yield* enqueueCronRun(entry).pipe(
          Effect.catchTags({
            AddJobError: () =>
              new DevCronOperationError({ message: `Failed to enqueue ${schedulerId}` }),
            GetQueueError: () => missingQueue(entry.jobId),
          }),
        );

        const id = yield* Option.fromNullable(job.id).pipe(
          Effect.mapError(
            () =>
              new DevCronOperationError({ message: `Enqueued ${schedulerId} without a job id` }),
          ),
        );

        return { id };
      }),
    ),
);
