import type { RedisError } from "@reintersect/effect/errors";
import type { CreateQueueError } from "#exports/errors/index";
import { createHash } from "node:crypto";
import {
  type IntegrationBlockNotification,
  IntegrationBlockNotifier,
} from "@reintersect/effect/services";
import { Clock, type ConfigError, Duration, Effect, Layer } from "effect";
import { Notifications } from "#exports/services/notifications";

const NOTIFY_RETRY_WINDOW = Duration.minutes(5);

interface NotifyIdOptions extends IntegrationBlockNotification {
  readonly now: number;
}

const notifyIdOf = ({ appId, blockId, memberId, text, link, now }: NotifyIdOptions) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        appId,
        blockId ?? null,
        memberId,
        text.trim(),
        link ?? null,
        Math.floor(now / Duration.toMillis(NOTIFY_RETRY_WINDOW)),
      ]),
    )
    .digest("hex");

export const IntegrationBlockNotifierLive = Layer.effect(
  IntegrationBlockNotifier,
  Effect.gen(function* () {
    const notify = yield* Notifications;

    const enqueue = Effect.fn("integrationBlocks.notifier.enqueue")(function* (
      notification: IntegrationBlockNotification,
    ) {
      const { blockId, installId, memberId, text, link } = notification;
      const notifyId = notifyIdOf({ ...notification, now: yield* Clock.currentTimeMillis });

      yield* notify("integration-block-notify", {
        payload: { blockId, installId, memberId, text, link, notifyId },
        idempotencyKey: notifyId,
      }).pipe(
        Effect.catchTag("AddNotificationError", () =>
          Effect.logWarning("Enqueueing an app notification failed", { blockId, installId }),
        ),
      );
    });

    return {
      send: (notifications: ReadonlyArray<IntegrationBlockNotification>) =>
        Effect.forEach(notifications, enqueue, { discard: true }),
    };
  }),
);

export const IntegrationBlockNotifierLayer: Layer.Layer<
  IntegrationBlockNotifier,
  ConfigError.ConfigError | CreateQueueError | RedisError
> = IntegrationBlockNotifierLive.pipe(Layer.provide(Notifications.Default));
