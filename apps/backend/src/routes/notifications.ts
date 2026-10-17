import {
  NotificationDeliveryEnvelopeSchema,
  type NotificationStreamEvent,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { currentTraceContext, traceContextLinks } from "@reintersect/effect/utils";
import { Effect, Mailbox, Option, pipe, Schema, Stream } from "effect";
import { parse } from "superjson";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { NotificationsRPC } from "#rpc";

export const NotificationRPCLive = NotificationsRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing NotificationRPC");

    return {
      ListenNotifications: Effect.fn("notifications.listenNotifications")(function* () {
        const redis = yield* RedisClientService;
        const { member } = yield* CurrentOrgAndMember;

        yield* Effect.logDebug("Listening for notifications");

        const socketTrace = yield* currentTraceContext;
        const socketLinks = traceContextLinks(Option.getOrUndefined(socketTrace));
        const channel = `reintersect::notifications::{${member.id}}`;
        const { subscribe } = yield* redis.subscribe(channel);

        const mailbox = yield* Mailbox.make<NotificationStreamEvent>();
        const stream = yield* subscribe;

        yield* pipe(
          stream,
          Stream.tap((event) =>
            Effect.gen(function* () {
              const { traceContext, ...delivery } = yield* Schema.decodeUnknown(
                NotificationDeliveryEnvelopeSchema,
              )(parse(event));
              const publishLinks = traceContextLinks(traceContext);

              yield* Effect.linkSpanCurrent(publishLinks);
              yield* Effect.annotateCurrentSpan({
                "messaging.destination.name": channel,
                "messaging.operation.name": "receive",
                "messaging.system": "redis",
                "notification.id": delivery.id,
                "notification.trace_continued": publishLinks.length > 0,
                "notification.type": delivery.notificationType,
              });

              yield* mailbox.offer(delivery);
            }).pipe(
              Effect.catchTag("ParseError", () =>
                Effect.logError("Invalid notification payload received", {
                  operation: "notification-subscription",
                  status: "invalid",
                }),
              ),
              Effect.withSpan("notifications.listenNotifications.deliver", {
                kind: "consumer",
                links: socketLinks,
                root: true,
              }),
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
