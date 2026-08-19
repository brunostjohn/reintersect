import type { Notifications } from "#exports/services/notifications";
import type { LayersProvidedByMainLive } from "#layers";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { DecisionPipelineScheduler } from "#services/decisionPipeline";
import type { MakeJobWorkerOptions, QueuedJob } from "./types";
import { RedisClientService } from "@reintersect/effect/services";
import { Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { Effect, Option, type Schema } from "effect";
import { CreateWorkerError } from "#exports/errors/index";
import { runInRootTraceContext } from "#services/workerTraceContext";
import { createJobProcessor, processQueuedJob } from "./processor";

export const makeJobWorker = Effect.fn("worker.make")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends
    | LayersProvidedByMainLive
    | DecisionPipelineScheduler
    | Notifications
    | SearchSyncScheduler,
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
  const processor = createJobProcessor({ definitionId: id, processJob, runtime });

  return yield* Effect.acquireRelease(
    Effect.try({
      try: () =>
        runInRootTraceContext(
          () =>
            new Worker(`background-jobs#job-{${id}}`, processor, {
              // @ts-expect-error - BullMQ and the shared Redis client expose different unions.
              connection: redisClient.getConnection,
              concurrency: 10,
              removeOnComplete: { count: 1000 },
              removeOnFail: { count: 5000 },
              telemetry: new BullMQOtel(`background-jobs-${id}`),
              ...options,
            }),
        ),
      catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
    }),
    (worker) => Effect.promise(() => worker.close()),
  );
});
