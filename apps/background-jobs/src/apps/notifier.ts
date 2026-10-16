import type { RedisError } from "@reintersect/effect/errors";
import type { CreateQueueError } from "#exports/errors/index";
import { createId } from "@paralleldrive/cuid2";
import {
  type IntegrationBlockNotification,
  IntegrationBlockNotifier,
} from "@reintersect/effect/services";
import { type ConfigError, Effect, Layer } from "effect";
import { Notifications } from "#exports/services/notifications";

export const IntegrationBlockNotifierLive = Layer.effect(
  IntegrationBlockNotifier,
  Effect.gen(function* () {
    const notify = yield* Notifications;

    const enqueue = Effect.fn("integrationBlocks.notifier.enqueue")(function* ({
      blockId,
      installId,
      memberId,
      text,
      link,
    }: IntegrationBlockNotification) {
      const notifyId = yield* Effect.sync(createId);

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
