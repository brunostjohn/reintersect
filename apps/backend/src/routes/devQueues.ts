import type { Queue } from "bullmq";
import { HttpApiBuilder } from "@effect/platform";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { Array, Effect, Option, pipe } from "effect";
import {
  DevJobActionBlockedError,
  DevJobNotFoundError,
  DevQueueNotFoundError,
  DevQueueOperationError,
  DevQueuesApi,
} from "#devApi";
import { jobToSummary, normalizeCounts, redactJobData } from "./devQueues.utils";

const MAX_PAGE_SIZE = 200;

const getQueueOr404 = Effect.fn("devQueues.getQueueOr404")(function* (jobId: string) {
  const backgroundJobs = yield* BackgroundJobs;

  return yield* backgroundJobs
    .getQueue(jobId)
    .pipe(Effect.catchTag("GetQueueError", () => new DevQueueNotFoundError({ jobId })));
});

interface GetJobOr404Options {
  queue: Queue;
  jobId: string;
  id: string;
}

const getJobOr404 = Effect.fn("devQueues.getJobOr404")(function* ({
  queue,
  jobId,
  id,
}: GetJobOr404Options) {
  const job = yield* Effect.tryPromise({
    try: () => queue.getJob(id),
    catch: (error) => new DevQueueOperationError({ message: String(error) }),
  });

  return yield* Option.fromNullable(job).pipe(
    Effect.mapError(() => new DevJobNotFoundError({ jobId, id })),
  );
});

interface QueueEntry {
  jobId: string;
  queue: Queue;
}

const summarizeQueue = Effect.fn("devQueues.summarizeQueue")(function* (entry: QueueEntry) {
  const [counts, isPaused] = yield* Effect.tryPromise({
    try: () => Promise.all([entry.queue.getJobCounts(), entry.queue.isPaused()]),
    catch: (error) => new DevQueueOperationError({ message: String(error) }),
  });

  return {
    jobId: entry.jobId,
    queueName: entry.queue.name,
    isPaused,
    counts: normalizeCounts(counts),
  };
});

export const DevQueuesApiLive = HttpApiBuilder.group(DevQueuesApi, "DevQueues", (handlers) =>
  handlers
    .handle(
      "listQueues",
      Effect.fn("devQueues.listQueues")(function* () {
        const backgroundJobs = yield* BackgroundJobs;

        const entries = yield* backgroundJobs.listQueues;

        return yield* Effect.forEach(entries, summarizeQueue, { concurrency: 8 });
      }),
    )
    .handle(
      "listJobs",
      Effect.fn("devQueues.listJobs")(function* ({ path: { jobId }, urlParams }) {
        const queue = yield* getQueueOr404(jobId);

        const { state, offset } = urlParams;
        const limit = Math.min(urlParams.limit, MAX_PAGE_SIZE);

        const [jobs, counts] = yield* Effect.tryPromise({
          try: () =>
            Promise.all([
              queue.getJobs([state], offset, offset + limit - 1),
              queue.getJobCounts(state),
            ]),
          catch: (error) => new DevQueueOperationError({ message: String(error) }),
        });

        return {
          jobs: pipe(
            jobs,
            Array.filterMap(Option.fromNullable),
            Array.map((job) => jobToSummary({ job, state })),
          ),
          total: counts[state] ?? 0,
        };
      }),
    )
    .handle(
      "getJob",
      Effect.fn("devQueues.getJob")(function* ({ path: { jobId, id } }) {
        const queue = yield* getQueueOr404(jobId);
        const job = yield* getJobOr404({ queue, jobId, id });

        const state = yield* Effect.tryPromise({
          try: () => job.getState(),
          catch: (error) => new DevQueueOperationError({ message: String(error) }),
        });
        const { data, redacted } = redactJobData({ jobId, data: job.data });

        return {
          ...jobToSummary({ job, state }),
          data: JSON.stringify(data ?? null),
          opts: JSON.stringify(job.opts ?? null),
          returnvalue: JSON.stringify(job.returnvalue ?? null),
          stacktrace: job.stacktrace ?? [],
          redacted,
        };
      }),
    )
    .handle(
      "removeJob",
      Effect.fn("devQueues.removeJob")(function* ({ path: { jobId, id } }) {
        const queue = yield* getQueueOr404(jobId);
        const job = yield* getJobOr404({ queue, jobId, id });

        yield* Effect.tryPromise({
          try: () => job.remove(),
          catch: (error) => new DevJobActionBlockedError({ message: String(error) }),
        });
      }),
    )
    .handle(
      "retryJob",
      Effect.fn("devQueues.retryJob")(function* ({ path: { jobId, id } }) {
        const queue = yield* getQueueOr404(jobId);
        const job = yield* getJobOr404({ queue, jobId, id });

        yield* Effect.tryPromise({
          try: () => job.retry(),
          catch: (error) => new DevJobActionBlockedError({ message: String(error) }),
        });
      }),
    )
    .handle(
      "setQueuePaused",
      Effect.fn("devQueues.setQueuePaused")(function* ({ path: { jobId }, payload }) {
        const queue = yield* getQueueOr404(jobId);

        yield* Effect.tryPromise({
          try: () => (payload.paused ? queue.pause() : queue.resume()),
          catch: (error) => new DevQueueOperationError({ message: String(error) }),
        });
      }),
    ),
);
