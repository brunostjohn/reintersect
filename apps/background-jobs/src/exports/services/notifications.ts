import type { NotificationIds, NotificationPayloads } from "@/notificationsList";
import { createId } from "@paralleldrive/cuid2";
import { RedisClientService } from "@reintersect/effect/services";
import { getTraceData } from "@sentry/bun";
import { type JobsOptions, Queue } from "bullmq";
import { Effect, Option, type Schema } from "effect";
import { AddNotificationError, CreateQueueError } from "@/exports/errors";

export interface AddNotificationOptions<Id extends NotificationIds> extends JobsOptions {
  payload: Schema.Schema.Type<NotificationPayloads[Id]>;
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
          new Queue("background-jobs#{notifications}", {
            // @ts-expect-error - errors because our type union is different than theirs
            connection: redisClient.getConnection,
          }),
        catch: (error) => new CreateQueueError({ originalError: Option.fromNullable(error) }),
      });

      return Effect.fn("notifications.add")(function* <Id extends NotificationIds>(
        id: Id,
        options: AddNotificationOptions<Id>,
      ) {
        const { "sentry-trace": sentryTrace, baggage: sentryBaggage } = getTraceData();

        return yield* Effect.tryPromise({
          try: () =>
            queue.add(
              `${id}-${options.idempotencyKey}`,
              {
                payload: options.payload,
                sentryTrace,
                sentryBaggage,
                timestamp: Date.now(),
                id: createId(),
                jobId: id,
                notificationId: id,
                actorId: options.actorId,
              },
              { ...options, jobId: `${id}-${options.idempotencyKey}` },
            ),
          catch: (error) => new AddNotificationError({ originalError: Option.fromNullable(error) }),
        });
      });
    }),
    dependencies: [RedisClientService.Default],
  },
) {}
