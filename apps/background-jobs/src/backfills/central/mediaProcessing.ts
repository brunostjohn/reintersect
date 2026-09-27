import type { ProcessBackfillOptions } from "./types";
import { Effect, Option, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { BackfillItemFailed, BackfillQueueUnavailable } from "./types";

export const MediaJobCheckpoint = Schema.Struct({
  queue: Schema.String,
  jobId: Schema.String,
  itemId: Schema.String,
});

export const readMediaJobCheckpoint = (request: ProcessBackfillOptions) =>
  Schema.decodeUnknownOption(MediaJobCheckpoint)(request.checkpoint).pipe(
    Option.filter(({ itemId }) => itemId === request.itemId),
  );

export const mediaJobState = Effect.fn("backfills.media.jobState")(function* (
  request: ProcessBackfillOptions,
  expectedQueue: string,
) {
  const jobs = yield* BackgroundJobs;

  const checkpoint = readMediaJobCheckpoint(request);

  if (Option.isNone(checkpoint) || checkpoint.value.queue !== expectedQueue)
    return "not_started" as const;

  const queue = yield* jobs.getQueue(checkpoint.value.queue);
  const job = yield* Effect.tryPromise({
    try: () => queue.getJob(checkpoint.value.jobId),
    catch: () => new BackfillQueueUnavailable(),
  }).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(job)) return yield* new BackfillItemFailed({ code: "queue_job_missing" });

  const state = yield* Effect.tryPromise({
    try: () => job.value.getState(),
    catch: () => new BackfillQueueUnavailable(),
  });

  if (state === "failed") return yield* new BackfillItemFailed({ code: "processing_failed" });
  if (state === "unknown") return yield* new BackfillItemFailed({ code: "queue_job_missing" });
  if (state === "completed") return "completed" as const;

  return "active" as const;
});
