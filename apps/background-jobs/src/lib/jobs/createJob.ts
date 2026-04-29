import type { Notifications } from "@/exports/services/notifications";
import type { LayersProvidedByMainLive } from "@/layers";
import type { MakeOptions, WorkerData } from "./types";
import * as OtelApi from "@opentelemetry/api";
import { RedisClientService } from "@reintersect/effect/services";
import { continueTrace, startSpan } from "@sentry/node";
import { type Job, Queue, Worker, type WorkerOptions } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { Effect, Layer, Option, Schema, type Scope, Sink, Stream } from "effect";
import { CreateQueueError, CreateWorkerError } from "@/exports/errors";

const tracer = OtelApi.trace.getTracer("reintersect-background-jobs");

const makeStream = Effect.fn("worker.makeStream")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  const redisClient = yield* RedisClientService;

  yield* Effect.log(`Creating worker for ${id}`);

  const stream = Stream.asyncPush<Job<WorkerData<Fields>>, CreateWorkerError, Scope.Scope>((emit) =>
    Effect.acquireRelease(
      Effect.gen(function* () {
        return yield* Effect.try({
          try: () =>
            new Worker<WorkerData<Fields>>(
              `background-jobs#job-{${id}}`,
              async (job) => {
                await tracer.startActiveSpan(
                  `worker.${id}.process`,
                  {
                    attributes: {
                      "job.id": job.id ?? "unknown",
                      "job.name": job.name,
                      "job.queue": `background-jobs::job-{${id}}`,
                      "job.attempts": job.attemptsMade,
                    },
                  },
                  async (span) => {
                    try {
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
                                "messaging.message.body.size": JSON.stringify(job.data.payload)
                                  .length,
                                "messaging.message.receive.latency":
                                  Date.now() - job.data.timestamp,
                                "messaging.message.retry.count": job.attemptsMade,
                              },
                            },
                            async () => {
                              await emit.single(job);
                            },
                          );
                        },
                      );
                    } catch (error) {
                      if (error instanceof Error) span.recordException(error);
                      span.setStatus({ code: OtelApi.SpanStatusCode.ERROR });
                      throw error;
                    } finally {
                      span.end();
                    }
                  },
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
                concurrency: 10,
                telemetry: new BullMQOtel(`background-jobs-${id}`),
                ...options,
              },
            ),
          catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
        });
      }),
      (handle) => Effect.promise(() => handle.close()),
    ),
  );

  return stream;
});

const makeSink = Effect.fn("worker.makeSink")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications,
>({
  id,
  run,
  payload: payloadSchema,
}: MakeOptions<Id, Fields, Errors, Dependencies> &
  Omit<WorkerOptions, "connection" | "telemetry">) {
  yield* Effect.log(`Creating sink for ${id}`);

  const sink = Sink.forEach(
    Effect.fn(`worker.${id}.sink.forEach`)(
      function* (job: Job<WorkerData<Fields>>) {
        yield* Effect.log(`Received job ${job.name}, running...`);
        const payload = yield* Schema.decodeUnknown(payloadSchema)(job.data.payload).pipe(
          Effect.onError((e) =>
            Effect.logError(`Failed to decode payload for job ${job.id}`, { cause: e }),
          ),
        );

        yield* run(payload, Option.fromNullable(job.data.mutationId)).pipe(
          Effect.flatMap(() =>
            Effect.gen(function* () {
              yield* Effect.log(`Job ${job.id} completed`);
              return yield* Effect.succeed(void 0);
            }),
          ),
          Effect.withSpan(`worker.${id}.run`),
          Effect.tap(() => Effect.annotateCurrentSpan("payload", job.data.payload)),
          Effect.catchAll((error) =>
            Effect.gen(function* () {
              yield* Effect.log(`Job ${job.name} failed: ${error}`, { error });
              yield* Effect.annotateCurrentSpan("error", error);
              return Effect.succeed(void 0);
            }),
          ),
        );
      },
      Effect.catchAll((error) =>
        Effect.gen(function* () {
          yield* Effect.logError(`Unknown error in worker.${id}.sink`, { cause: error });
          return Effect.succeed(void 0);
        }),
      ),
    ),
  );

  return sink;
});

const makeLayer = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications,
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

      yield* Stream.run(stream, sink);
    }).pipe(Effect.withSpan(`worker.${id}.makeLayer`)),
  );

const makeClient = Effect.fn("worker.makeClient")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications,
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
  Dependencies extends LayersProvidedByMainLive | Notifications,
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
