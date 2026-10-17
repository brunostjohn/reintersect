import type { MakeJobWorkerOptions, MakeOptions, WorkerData } from "./types";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Queue, type WorkerOptions } from "bullmq";
import { Effect, Layer, Option, type Schema } from "effect";
import { CreateQueueError } from "#exports/errors/index";
import { withStallDefaults } from "./stallOptions";
import { makeJobWorker } from "./worker";

const makeLayer = <Id extends string, Fields extends Schema.Struct.Fields, Errors, Dependencies>({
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
}: MakeClientOptions) {
  const redisClient = yield* RedisClientService;

  const queue = yield* Effect.try({
    try: () =>
      new Queue<WorkerData<Fields>>(`background-jobs#job-{${id}}`, {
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
  Dependencies,
>({
  id,
  payload,
  run,
  onFinalFailure,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) => {
  const workerOptions = withStallDefaults(options);

  return {
    id: id as Id,
    layer: makeLayer({ id: id as Id, payload, run, onFinalFailure, ...workerOptions }),
    client: makeClient<Fields>({ id, ...workerOptions }),
    payload,
    run,
    onFinalFailure,
    workerOptions,
  } as const;
};
