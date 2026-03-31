import { type Notification, NotificationSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Mailbox, pipe, Queue, Schema, Stream } from "effect";
import { parse } from "superjson";
import { CurrentOrgAndMember } from "@/middleware";
import { NotificationsRPC } from "@/rpc";

export const NotificationRPCLive = NotificationsRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing NotificationRPC");

    return {
      ListenNotifications: Effect.fn("notifications.listenNotifications")(
        function* () {
          const redis = yield* RedisClientService;
          const { member } = yield* CurrentOrgAndMember;

          yield* Effect.logDebug("Listening for notifications");

          const { subscribe } = yield* redis.subscribe<string>(
            `reintersect::notifications::{${member.id}}`,
          );

          const mailbox = yield* Mailbox.make<Notification>();
          const queue = yield* subscribe;

          yield* pipe(
            Stream.fromQueue(queue),
            Stream.tap((event) =>
              Effect.gen(function* () {
                yield* Effect.logDebug("New notification received", { event });

                const notification = yield* Schema.decodeUnknown(NotificationSchema)(parse(event));

                yield* Effect.logDebug(`Notification validated ${notification.id}`, {
                  notification,
                });

                yield* mailbox.offer(notification);
              }).pipe(
                Effect.onError((cause) =>
                  Effect.logError("Error in notifications.listenNotifications.stream", { cause }),
                ),
                Effect.withSpan("notifications.listenNotifications.stream.offer"),
              ),
            ),
            Stream.runDrain,
            Effect.ensuring(
              Effect.gen(function* () {
                yield* Queue.shutdown(queue);
                yield* mailbox.end;
                yield* Effect.logDebug(`Notification subscription ended for ${member.id}`);
              }),
            ),
            Effect.forkScoped,
            Effect.withSpan("notifications.listenNotifications.stream"),
          );

          return mailbox;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle notifications.listenNotifications", { cause: e }),
        ),
      ),
    };
  }),
);
