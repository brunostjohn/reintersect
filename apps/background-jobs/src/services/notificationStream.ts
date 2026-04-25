import type { WorkerData } from "@/lib/jobs/types";
import type { AllNotificationPayloadTypes } from "@/notificationsList";
import { RedisClientService } from "@reintersect/effect/services";
import { continueTrace, startSpan } from "@sentry/node";
import { type Job, Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { Effect, Option, type Scope, Stream } from "effect";
import { CreateWorkerError } from "@/exports/errors";

export class NotificationStream extends Effect.Service<NotificationStream>()(
  "@reintersect/worker/notificationStream",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* Effect.logDebug("creating stream for notifications");

      const stream = Stream.asyncPush<
        Job<WorkerData<AllNotificationPayloadTypes> & { actorId: string; notificationId: string }>,
        CreateWorkerError,
        Scope.Scope
      >((emit) =>
        Effect.acquireRelease(
          Effect.gen(function* () {
            return yield* Effect.try({
              try: () =>
                new Worker<
                  WorkerData<AllNotificationPayloadTypes> & {
                    actorId: string;
                    notificationId: string;
                  }
                >(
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
                              "messaging.destination.name": "background-jobs::notifications",
                              "messaging.message.body.size": JSON.stringify(job.data.payload)
                                .length,
                              "messaging.message.receive.latency": Date.now() - job.data.timestamp,
                              "messaging.message.retry.count": job.attemptsMade,
                            },
                          },
                          async () => {
                            // console.log({name:job.name, payload:job.data});
                            await emit.single(job);
                          },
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
                    concurrency: 10,
                    telemetry: new BullMQOtel("background-jobs-notifications"),
                  },
                ),
              catch: (error) =>
                new CreateWorkerError({ originalError: Option.fromNullable(error) }),
            });
          }),
          (handle) => Effect.promise(() => handle.close()),
        ),
      );

      return {
        getStream: Effect.succeed(stream),
      };
    }),
  },
) {}
