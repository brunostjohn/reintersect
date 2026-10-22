import type { JobSchedulerJson, Queue } from "bullmq";
import { isDeepStrictEqual } from "node:util";
import { Array, Clock, Cron, Effect, HashSet, Layer, Option, pipe } from "effect";
import { type CronJobEntry, crons } from "#cronsList";
import { AddJobError, CronSchedulerError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { type JobDefinitionIds, jobDefinitions } from "#jobDefinitionsList";

interface SchedulerFailureOptions {
  readonly error: unknown;
  readonly jobId: string;
  readonly operation: "list" | "remove" | "upsert";
  readonly schedulerId?: string;
}

interface ReconcileQueueOptions {
  readonly entries: ReadonlyArray<CronJobEntry>;
  readonly jobId: JobDefinitionIds;
}

interface SchedulerEntryOptions {
  readonly entry: CronJobEntry;
  readonly queue: Queue;
}

interface RemoveSchedulerOptions {
  readonly jobId: string;
  readonly queue: Queue;
  readonly schedulerId: string;
}

interface CurrentScheduler extends JobSchedulerJson<unknown> {
  readonly next: number;
}

const schedulerFailure = ({ error, jobId, operation, schedulerId }: SchedulerFailureOptions) =>
  new CronSchedulerError({
    jobId,
    operation,
    originalError: Option.fromNullable(error),
    schedulerId: Option.fromNullable(schedulerId),
  });

const makeRunData = (entry: CronJobEntry, payload: CronJobEntry["payload"]) => ({
  id: entry.schedulerId,
  jobId: entry.jobId,
  payload,
  timestamp: 0,
});

const makeTemplateData = (entry: CronJobEntry) => ({
  cron: {
    ...(entry.monitorInLocalDevelopment ? { monitorInLocalDevelopment: true } : {}),
    pattern: entry.schedule.pattern,
    schedulerId: entry.schedulerId,
    tz: entry.schedule.timeZone,
  },
  ...makeRunData(entry, entry.payload),
});

const makeTemplateOptions = (entry: CronJobEntry) => ({
  ...entry.opts,
  telemetry: { omitContext: true },
});

const isCurrentScheduler = (
  entry: CronJobEntry,
  scheduler: JobSchedulerJson<unknown>,
): scheduler is CurrentScheduler =>
  scheduler.name === entry.schedulerId &&
  scheduler.pattern === entry.schedule.pattern &&
  scheduler.tz === entry.schedule.timeZone &&
  scheduler.endDate === undefined &&
  scheduler.every === undefined &&
  scheduler.limit === undefined &&
  scheduler.offset === undefined &&
  typeof scheduler.next === "number" &&
  isDeepStrictEqual(scheduler.template?.data, makeTemplateData(entry)) &&
  isDeepStrictEqual(scheduler.template?.opts, makeTemplateOptions(entry));

const upsertScheduler = Effect.fn("cronScheduler.upsert")(function* ({
  entry,
  queue,
}: SchedulerEntryOptions) {
  const timestamp = yield* Clock.currentTimeMillis;

  yield* Effect.tryPromise({
    try: () =>
      queue.upsertJobScheduler(
        entry.schedulerId,
        { pattern: entry.schedule.pattern, tz: entry.schedule.timeZone },
        {
          data: makeTemplateData(entry),
          name: entry.schedulerId,
          opts: makeTemplateOptions(entry),
        },
      ),
    catch: (error) =>
      schedulerFailure({
        error,
        jobId: entry.jobId,
        operation: "upsert",
        schedulerId: entry.schedulerId,
      }),
  });
  yield* Effect.logInfo("Upserted cron scheduler", {
    jobId: entry.jobId,
    nextRun: Cron.next(entry.schedule.cron, timestamp).toISOString(),
    pattern: entry.schedule.pattern,
    schedulerId: entry.schedulerId,
    timeZone: entry.schedule.timeZone,
  });
});

const removeScheduler = Effect.fn("cronScheduler.remove")(function* ({
  jobId,
  queue,
  schedulerId,
}: RemoveSchedulerOptions) {
  const removed = yield* Effect.tryPromise({
    try: () => queue.removeJobScheduler(schedulerId),
    catch: (error) =>
      schedulerFailure({
        error,
        jobId,
        operation: "remove",
        schedulerId,
      }),
  });

  yield* Effect.logInfo("Removed stale cron scheduler", {
    jobId,
    schedulerId,
  }).pipe(Effect.when(() => removed));
});

export const enqueueCronRun = Effect.fn("cronScheduler.enqueueCronRun")(function* (
  entry: CronJobEntry,
) {
  const backgroundJobs = yield* BackgroundJobs;

  const queue = yield* backgroundJobs.getQueue(entry.jobId);

  return yield* Effect.tryPromise({
    try: () =>
      queue.add(
        entry.schedulerId,
        makeRunData(entry, entry.manualRunPayload ?? entry.payload),
        makeTemplateOptions(entry),
      ),
    catch: (error) =>
      new AddJobError({ jobId: entry.jobId, originalError: Option.fromNullable(error) }),
  });
});

const reconcileQueue = Effect.fn("cronScheduler.reconcileQueue")(function* ({
  entries,
  jobId,
}: ReconcileQueueOptions) {
  const backgroundJobs = yield* BackgroundJobs;

  const queue = yield* backgroundJobs.getQueue(jobId);
  const schedulers = yield* Effect.tryPromise({
    try: () => queue.getJobSchedulers(),
    catch: (error) => schedulerFailure({ error, jobId, operation: "list" }),
  });
  const queueEntries = pipe(
    entries,
    Array.filter((entry) => entry.jobId === jobId),
  );

  yield* Effect.forEach(
    queueEntries,
    (entry) =>
      pipe(
        schedulers,
        Array.findFirst(({ key }) => key === entry.schedulerId),
        Option.filter((scheduler) => isCurrentScheduler(entry, scheduler)),
        Option.match({
          onNone: () => upsertScheduler({ entry, queue }),
          onSome: (scheduler) =>
            Effect.logInfo("Preserved cron scheduler", {
              jobId,
              nextRun: new Date(scheduler.next).toISOString(),
              schedulerId: entry.schedulerId,
            }),
        }),
      ),
    { discard: true },
  );

  const expectedIds = pipe(
    queueEntries,
    Array.map(({ schedulerId }) => schedulerId),
    HashSet.fromIterable,
  );
  yield* Effect.forEach(
    schedulers,
    (scheduler) =>
      removeScheduler({
        jobId,
        queue,
        schedulerId: scheduler.key,
      }).pipe(Effect.when(() => !HashSet.has(expectedIds, scheduler.key))),
    { discard: true },
  );
});

export const reconcileCronSchedulers = Effect.fn("cronScheduler.reconcile")(
  (entries: ReadonlyArray<CronJobEntry>) =>
    Effect.forEach(jobDefinitions, ({ id }) => reconcileQueue({ entries, jobId: id }), {
      discard: true,
    }),
);

export const CronSchedulerLive = Layer.effectDiscard(reconcileCronSchedulers(crons));
