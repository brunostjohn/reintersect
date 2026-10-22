import type { DefineJobOptions, WorkerData } from "./types";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Queue } from "bullmq";
import { Effect, Option, type Schema } from "effect";
import { CreateQueueError } from "#exports/errors/index";
import { type JobWorkerOptions, withStallDefaults } from "./stallOptions";

type MakeClientOptions = { readonly id: string } & JobWorkerOptions;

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

export const defineJob = <Id extends string, Fields extends Schema.Struct.Fields>({
  id,
  payload,
  ...options
}: DefineJobOptions<Id, Fields>) => {
  const workerOptions = withStallDefaults(options);

  return {
    id: id as Id,
    payload,
    workerOptions,
    client: makeClient<Fields>({ id, ...workerOptions }),
  } as const;
};
