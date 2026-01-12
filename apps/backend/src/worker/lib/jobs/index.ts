import { Effect, Schema, Stream, StreamEmit, Chunk, Option, Scope, Layer, Sink } from "effect";
import { Worker, type Job, type WorkerOptions } from "bullmq";
import { RedisClientService } from "@/services";
import { BullMQOtel } from "bullmq-otel";

interface MakeOptions<Id extends string, Fields extends Schema.Struct.Fields, Errors> {
  id: Id;
  payload: Schema.Struct<Fields>;
  run: (payload: Schema.Schema.Type<Schema.Struct<Fields>>) => Effect.Effect<void, Errors>;
}

interface WorkerData<Fields extends Schema.Struct.Fields> {
  payload: Schema.Schema.Type<Schema.Struct<Fields>>;
  id: string;
  timestamp: number;
  sentryTrace: string;
  sentryBaggage: string;
  jobId: string;
}

export class CreateWorkerError extends Schema.TaggedError<CreateWorkerError>("CreateWorkerError")(
  "CreateWorkerError",
  {
    originalError: Schema.Option(Schema.Any),
  }
) {}

const makeStream = Effect.fn("worker.makeStream")(function* <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors> & Omit<WorkerOptions, "connection" | "telemetry">) {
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
              await emit(Effect.succeed(Chunk.of(job)));
            },
            {
              // @ts-expect-error - this is fine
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
>({ id, run }: MakeOptions<Id, Fields, Errors> & Omit<WorkerOptions, "connection" | "telemetry">) {
  yield* Effect.log(`Creating sink for ${id}`);

  const sink = Sink.forEach(
    Effect.fn("worker.${id}.sink.forEach")(function* (job: Job<WorkerData<Fields>>) {
      yield* Effect.log(`Received job ${job.id}, running...`);
      yield* run(job.data.payload).pipe(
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

const makeLayer = <Id extends string, Fields extends Schema.Struct.Fields, Errors>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors> & Omit<WorkerOptions, "connection" | "telemetry">) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const stream = yield* makeStream({ id, payload, run, ...options });
      const sink = yield* makeSink({ id, payload, run, ...options });

      yield* Stream.run(stream, sink).pipe(Effect.forkScoped);
    }).pipe(Effect.withSpan(`worker.${id}.makeLayer`))
  );

export const make = <Id extends string, Fields extends Schema.Struct.Fields, Errors>({
  id,
  payload,
  run,
  ...options
}: MakeOptions<Id, Fields, Errors> & Omit<WorkerOptions, "connection" | "telemetry">) => ({
  id,
  layer: makeLayer({ id, payload, run, ...options }),
});
