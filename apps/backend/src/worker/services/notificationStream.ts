import { Effect, Chunk, Stream, StreamEmit, Scope, Option } from "effect";
import { RedisClientService } from "@/services";
import { Worker, Job } from "bullmq";
import { CreateWorkerError, WorkerData } from "../lib/jobs";
import { continueTrace, startSpan } from "@sentry/node";
import { BullMQOtel } from "bullmq-otel";
import { AllNotificationPayloadTypes } from "../notificationsList";

export class NotificationStream extends Effect.Service<NotificationStream>()(
  "@reintersect/worker/notificationStream",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* Effect.logDebug("creating stream for notifications");

      const stream = Stream.asyncScoped(
        Effect.fn(`notifications.stream`)(function* (
          emit: StreamEmit.Emit<
            Scope.Scope,
            CreateWorkerError,
            Job<
              WorkerData<AllNotificationPayloadTypes> & { actorId: string; notificationId: string }
            >,
            void
          >
        ) {
          const worker = yield* Effect.try({
            try: () =>
              new Worker<
                WorkerData<AllNotificationPayloadTypes> & {
                  actorId: string;
                  notificationId: string;
                }
              >(
                `background-jobs#notifications`,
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
                            "messaging.destination.name": `background-jobs::notifications`,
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
                  connection: redis.getConnection,
                  removeOnComplete: {
                    count: 1000,
                  },
                  removeOnFail: {
                    count: 5000,
                  },
                  concurrency: 50,
                  telemetry: new BullMQOtel(`background-jobs-notifications`),
                }
              ),
            catch: (error) => new CreateWorkerError({ originalError: Option.fromNullable(error) }),
          });

          yield* Effect.addFinalizer(
            Effect.fn(`notifications.closeStream`)(function* () {
              yield* Effect.log(`Closing worker for notifications`);
              yield* Effect.promise(() => worker.close());
            })
          );
        })
      );

      return {
        getStream: Effect.succeed(stream),
      };
    }),
  }
) {}
