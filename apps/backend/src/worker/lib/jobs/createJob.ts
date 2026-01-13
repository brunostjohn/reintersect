import { Effect, Schema, Stream, StreamEmit, Chunk, Option, Scope, Layer, Sink } from "effect";
import { Worker, type Job, type WorkerOptions, Queue } from "bullmq";
import { Notifications, RedisClientService } from "@/services";
import { BullMQOtel } from "bullmq-otel";
import { continueTrace, startSpan } from "@sentry/node";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { MakeOptions, WorkerData } from "./types";
import { CreateWorkerError, CreateQueueError } from "./errors";

const makeStream = Effect.fn("worker.makeStream")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized | Notifications,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  const redisClient = yield* RedisClientService;

  yield* Effect.log(`Creating worker for ${id}`);

  const stream = Stream.asyncScoped(
    Effect.fn(`worker.${id}.stream`)(function* (
      emit: StreamEmit.Emit<Scope.Scope, CreateWorkerError, Job<WorkerData<Fields>>, void>
    ) {
      const worker = yield* Effect.try({
        try: () =>
          new Worker<WorkerData<Fields>>(
            `background-jobs::job-{${id}}`,
            async (job) => {
              await continueTrace(
                { sentryTrace: job.data.sentryTrace, baggage: job.data.sentryBaggage },
                async () => {
                  await startSpan(
                    {
                      name: "background-jobs-consumer-run",
                      op: "queue.process",
                      attributes: {
                        "messaging.message.id": job.id,
                        "messaging.destination.name": `background-jobs::job-{${id}}`,
                        "messaging.message.body.size": JSON.stringify(job.data.payload).length,
                        "messaging.message.receive.latency": Date.now() - job.data.timestamp,
                        "messaging.message.retry.count": job.attemptsMade,
                      },
                    },
                    async () => await emit(Effect.succeed(Chunk.of(job)))
                  );
                }
              );
            },
            {
              // @ts-expect-error - errors because our type union is different than theirs
              connection: redisClient.getConnection,
              removeOnComplete: {
                count: 1000,
              },
              removeOnFail: {
                count: 5000,
              },
              concurrency: 50,
              telemetry: new BullMQOtel(`background-jobs-${id}`),
              ...options,
            }
          ),
        catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
      });

      yield* Effect.addFinalizer(
        Effect.fn(`worker.${id}.closeStream`)(function* () {
          yield* Effect.log(`Closing worker for ${id}`);
          yield* Effect.promise(() => worker.close());
        })
      );
    })
  );

  return stream;
});

const makeSink = Effect.fn("worker.makeSink")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized | Notifications,
>({
  id,
  run,
  payload: payloadSchema,
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  yield* Effect.log(`Creating sink for ${id}`);

  const sink = Sink.forEach(
    Effect.fn("worker.${id}.sink.forEach")(function* (job: Job<WorkerData<Fields>>) {
      yield* Effect.log(`Received job ${job.id}, running...`);
      const payload = yield* Schema.decodeUnknown(payloadSchema)(job.data.payload);
      yield* run(payload).pipe(
        Effect.withSpan(`worker.${id}.run`),
        Effect.tap(() => Effect.annotateCurrentSpan("payload", job.data.payload)),
        Effect.onError(
          Effect.fn("worker.${id}.run.onError")(function* (error) {
            yield* Effect.log(`Job ${job.id} failed: ${error}`);
            yield* Effect.annotateCurrentSpan("error", error);
          })
        )
      );
      yield* Effect.log(`Job ${job.id} completed`);
    })
  );

  return sink;
});

const makeLayer = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized | Notifications,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const stream = yield* makeStream({ id, payload, run, ...options });
      const sink = yield* makeSink({ id, payload, run, ...options });

      yield* Stream.run(stream, sink).pipe(Effect.forkScoped);
    }).pipe(Effect.withSpan(`worker.${id}.makeLayer`))
  );

const makeClient = Effect.fn("worker.${id}.client")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized | Notifications,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  const redisClient = yield* RedisClientService;
  const queue = yield* Effect.try({
    try: () =>
      new Queue<WorkerData<Fields>>(`background-jobs::job-{${id}}`, {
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
  Dependencies extends LayersProvidedByMainLiveUnmemoized | Notifications,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) =>
  ({
    id: id as Id,
    layer: makeLayer({ id: id as Id, payload, run, ...options }),
    client: makeClient({ id: id as Id, payload, run, ...options }),
    payload,
  }) as const;
