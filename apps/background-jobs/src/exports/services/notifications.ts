import type { NotificationIds, NotificationPayloads } from "#notificationsList";
import type { NotificationQueueData } from "#services/notificationWorker";
import { createId } from "@paralleldrive/cuid2";
import { CurrentProduct } from "@reintersect/effect/product";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { currentTraceContext } from "@reintersect/effect/utils";
import { type JobsOptions, Queue } from "bullmq";
import { Effect, FiberRef, Option, type Schema } from "effect";
import { AddNotificationError, CreateQueueError } from "#exports/errors/index";
import { enqueueWithResilience } from "#lib/jobs/enqueueWithResilience";
import { createNotificationQueueOptions } from "#lib/notifications/jobOptions";

export interface AddNotificationOptions<Id extends NotificationIds> extends JobsOptions {
  payload: Schema.Schema.Encoded<NotificationPayloads[Id]>;
  idempotencyKey: string;
  actorId?: string;
}

export class Notifications extends Effect.Service<Notifications>()(
  "@reintersect/backend/notifications/Notifications",
  {
    effect: Effect.gen(function* () {
      const redisClient = yield* RedisClientService;

      const queue = yield* Effect.try({
        try: () =>
          new Queue(
            "background-jobs#{notifications}",
            createNotificationQueueOptions(redisClient.getConnection),
          ),
        catch: (error) => new CreateQueueError({ originalError: Option.fromNullable(error) }),
      });

      return Effect.fn("notifications.add")(function* <Id extends NotificationIds>(
        id: Id,
        options: AddNotificationOptions<Id>,
      ) {
        const { actorId, idempotencyKey, payload, ...jobOptions } = options;
        const traceContext = yield* currentTraceContext;
        const product = yield* FiberRef.get(CurrentProduct);

        yield* Effect.annotateCurrentSpan({
          "messaging.destination.name": queue.name,
          "messaging.message.id": `${id}-${idempotencyKey}`,
          "messaging.operation.name": "send",
          "messaging.system": "bullmq",
          "notification.type": id,
        });

        return yield* enqueueWithResilience({
          effect: Effect.tryPromise({
            try: () =>
              queue.add(
                `${id}-${idempotencyKey}`,
                {
                  payload,
                  product,
                  notificationId: id,
                  timestamp: Date.now(),
                  id: createId(),
                  jobId: id,
                  actorId,
                  ...(Option.isSome(traceContext) ? { traceContext: traceContext.value } : {}),
                } satisfies NotificationQueueData,
                {
                  ...jobOptions,
                  jobId: `${id}-${idempotencyKey}`,
                  telemetry: { omitContext: true },
                },
              ),
            catch: (error) =>
              new AddNotificationError({ originalError: Option.fromNullable(error) }),
          }),
          jobId: id,
        });
      });
    }),
    dependencies: [RedisClientService.Default],
  },
) {}
