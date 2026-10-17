import type { MakeJobWorkerOptions, QueuedJob } from "./types";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Worker } from "bullmq";
import { Effect, Option, type Schema } from "effect";
import { CreateWorkerError } from "#exports/errors/index";
import { createWorkerTelemetry } from "#services/workerTelemetry";
import { runInRootTraceContext } from "#services/workerTraceContext";
import { trackActiveJob } from "./activeJobs";
import { createJobProcessor, processQueuedJob } from "./processor";
import { withStallDefaults } from "./stallOptions";

export const makeJobWorker = Effect.fn("worker.make")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies,
>({
  id,
  payload,
  run,
  onFinalFailure,
  ...options
}: MakeJobWorkerOptions<Id, Fields, Errors, Dependencies>) {
  const redisClient = yield* RedisClientService;

  const runtime = yield* Effect.runtime<
    Dependencies | Schema.Schema.Context<Schema.Struct<Fields>>
  >();

  const processJob = (job: QueuedJob<Fields>) =>
    processQueuedJob({ definitionId: id, job, payloadSchema: payload, run, onFinalFailure });
  const processor = trackActiveJob(createJobProcessor({ definitionId: id, processJob, runtime }));

  return yield* Effect.acquireRelease(
    Effect.try({
      try: () =>
        runInRootTraceContext(
          () =>
            new Worker(`background-jobs#job-{${id}}`, processor, {
              connection: redisClient.getConnection,
              concurrency: 10,
              removeOnComplete: { count: 1000 },
              removeOnFail: { count: 5000 },
              telemetry: createWorkerTelemetry(`background-jobs-${id}`),
              ...withStallDefaults(options),
            }),
        ),
      catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
    }),
    (worker) => Effect.promise(() => worker.close()),
  );
});
