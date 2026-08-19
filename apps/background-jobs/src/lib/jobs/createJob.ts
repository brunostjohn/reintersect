import type { Notifications } from "#exports/services/notifications";
import type { LayersProvidedByMainLive } from "#layers";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { DecisionPipelineScheduler } from "#services/decisionPipeline";
import type { MakeJobWorkerOptions, MakeOptions, WorkerData } from "./types";
import { RedisClientService } from "@reintersect/effect/services";
import { Queue, type WorkerOptions } from "bullmq";
import { Effect, Layer, Option, type Schema } from "effect";
import { CreateQueueError } from "#exports/errors/index";
import { makeJobWorker } from "./worker";

const makeLayer = <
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
}: MakeJobWorkerOptions<Id, Fields, Errors, Dependencies>) =>
  Layer.scopedDiscard(
    makeJobWorker({ id, payload, run, onFinalFailure, ...options }).pipe(
      Effect.withSpan(`worker.${id}.acquire`),
    ),
  );

type MakeClientOptions = { readonly id: string } & Omit<WorkerOptions, "connection" | "telemetry">;

const makeClient = Effect.fn("worker.makeClient")(function* <Fields extends Schema.Struct.Fields>({
  id,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  const redisClient = yield* RedisClientService;

  const queue = yield* Effect.try({
    try: () =>
      new Queue<WorkerData<Fields>>(`background-jobs#job-{${id}}`, {
        // @ts-expect-error - errors because our type union is different than theirs
        connection: redisClient.getConnection,
        ...options,
      }),
    catch: (error) => new CreateQueueError({ originalError: Option.fromNullable(error) }),
  });
  return queue;
});

export const createJob = <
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
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) =>
  ({
    id: id as Id,
    layer: makeLayer({ id: id as Id, payload, run, onFinalFailure, ...options }),
    client: makeClient<Fields>({ id, ...options }),
    payload,
    run,
  }) as const;
