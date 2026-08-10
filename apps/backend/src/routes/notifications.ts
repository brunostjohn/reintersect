import {
  NotificationDeliverySchema,
  type NotificationStreamEvent,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Mailbox, pipe, Schema, Stream } from "effect";
import { parse } from "superjson";
import { CurrentOrgAndMember } from "#middleware/index";
import { NotificationsRPC } from "#rpc";

export const NotificationRPCLive = NotificationsRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing NotificationRPC");

    return {
      ListenNotifications: Effect.fn("notifications.listenNotifications")(function* () {
        const redis = yield* RedisClientService;
        const { member } = yield* CurrentOrgAndMember;

        yield* Effect.logDebug("Listening for notifications");

        const { subscribe } = yield* redis.subscribe(`reintersect::notifications::{${member.id}}`);

        const mailbox = yield* Mailbox.make<NotificationStreamEvent>();
        const stream = yield* subscribe;

        yield* pipe(
          stream,
          Stream.tap((event) =>
            Effect.gen(function* () {
              yield* Effect.logDebug("New notification received", {
                operation: "notification-subscription",
                status: "received",
              });

              const delivery = yield* Schema.decodeUnknown(NotificationDeliverySchema)(
                parse(event),
              );

              yield* Effect.logDebug("Notification validated", {
                notificationId: delivery.id,
                operation: "notification-subscription",
                status: "validated",
              });

              yield* mailbox.offer(delivery);
            }).pipe(
              Effect.catchTag("ParseError", () =>
                Effect.logError("Invalid notification payload received", {
                  operation: "notification-subscription",
                  status: "invalid",
                }),
              ),
              Effect.withSpan("notifications.listenNotifications.stream.offer"),
            ),
          ),
          Stream.runDrain,
          Effect.ensuring(
            Effect.gen(function* () {
              yield* mailbox.end;
              yield* Effect.logDebug("Notification subscription ended", {
                memberId: member.id,
                operation: "notification-subscription",
                status: "ended",
              });
            }),
          ),
          Effect.forkScoped,
          Effect.withSpan("notifications.listenNotifications.stream"),
        );
        yield* mailbox.offer({ kind: "notificationReady" });

        return mailbox;
      }),
    };
  }),
);
