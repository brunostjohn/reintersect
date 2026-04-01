import { RedisClientService } from "@reintersect/effect/services";
import { continueTrace, startSpan } from "@sentry/node";
import { type Job, Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { Chunk, Effect, Option, type Scope, Stream, type StreamEmit } from "effect";
import { CreateWorkerError } from "@/exports/errors";

export class NotificationWorker extends Effect.Service<NotificationWorker>()(
  "@reintersect/worker/notificationWorker",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const stream = () =>
        Stream.asyncScoped(
          Effect.fn("notificationWorker.stream")(function* (
            emit: StreamEmit.Emit<Scope.Scope, CreateWorkerError, Job, void>,
          ) {
            const worker = yield* Effect.try({
              try: () =>
                new Worker(
                  "background-jobs#{notifications}",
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
                              "messaging.destination.name": "background-jobs::notification-job",
                              "messaging.message.body.size": JSON.stringify(job.data.payload)
                                .length,
                              "messaging.message.receive.latency": Date.now() - job.data.timestamp,
                              "messaging.message.retry.count": job.attemptsMade,
                            },
                          },
                          async () => await emit(Effect.succeed(Chunk.of(job))),
                        );
                      },
                    );
                  },
                  {
                    // @ts-expect-error - errors because our type union is different than theirs
                    connection: redis.getConnection,
                    removeOnComplete: {
                      count: 1000,
                    },
                    removeOnFail: {
                      count: 5000,
                    },
                    concurrency: 50,
                    telemetry: new BullMQOtel("background-jobs-notification"),
                  },
                ),
              catch: (error) =>
                new CreateWorkerError({ originalError: Option.fromNullable(error) }),
            });

            yield* Effect.addFinalizer(
              Effect.fn("notificationWorker.close")(function* () {
                yield* Effect.log("Closing worker for notification");
                yield* Effect.promise(() => worker.close());
              }),
            );
          }),
        );

      return {
        stream,
      };
    }),
  },
) {}
