import { describe, expect, it } from "@effect/vitest";
import { IntegrationBlockNotifier } from "@reintersect/effect/services";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import { IntegrationBlockNotifierLive } from "#apps/notifier";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const NotifierTestLayer = IntegrationBlockNotifierLive.pipe(
  Layer.provideMerge(NotificationsTestLayer),
);

describe("IntegrationBlockNotifierLive", () => {
  it.effect("queues one integration-block-notify job per recipient with its own key", () =>
    Effect.gen(function* () {
      const notifier = yield* IntegrationBlockNotifier;
      const queued = yield* NotificationsTest;

      yield* notifier.send([
        { blockId: "block_1", appId: "app_1", installId: "install_1", memberId: "m1", text: "Hi" },
        { blockId: "block_1", appId: "app_1", installId: "install_1", memberId: "m2", text: "Yo" },
      ]);

      const scheduled = yield* queued.getScheduledNotifications;
      const keys = scheduled.map(({ idempotencyKey }) => idempotencyKey);

      expect(scheduled).toEqual([
        expect.objectContaining({
          id: "integration-block-notify",
          payload: {
            blockId: "block_1",
            installId: "install_1",
            memberId: "m1",
            text: "Hi",
            notifyId: keys[0],
          },
        }),
        expect.objectContaining({
          id: "integration-block-notify",
          payload: {
            blockId: "block_1",
            installId: "install_1",
            memberId: "m2",
            text: "Yo",
            notifyId: keys[1],
          },
        }),
      ]);
      expect(new Set(keys).size).toBe(2);
    }).pipe(Effect.provide(NotifierTestLayer)),
  );

  it.effect("gives a retried send the same key and a later one a new key", () =>
    Effect.gen(function* () {
      const notifier = yield* IntegrationBlockNotifier;
      const queued = yield* NotificationsTest;
      const notification = {
        appId: "app_1",
        installId: "install_1",
        memberId: "m1",
        text: "Deployed",
      };

      yield* notifier.send([notification]);
      yield* notifier.send([{ ...notification, text: " Deployed " }]);
      yield* TestClock.adjust(Duration.minutes(5));
      yield* notifier.send([notification]);

      const keys = Array.map(yield* queued.getScheduledNotifications, (job) => job.idempotencyKey);

      expect(keys[0]).toBe(keys[1]);
      expect(keys[2]).not.toBe(keys[0]);
    }).pipe(Effect.provide(NotifierTestLayer)),
  );

  it.effect("queues a standalone app notification with its install and link", () =>
    Effect.gen(function* () {
      const notifier = yield* IntegrationBlockNotifier;
      const queued = yield* NotificationsTest;

      yield* notifier.send([
        {
          appId: "app_1",
          installId: "install_1",
          memberId: "m1",
          text: "Deployed",
          link: "https://deploys.example.com/1",
        },
      ]);

      const [scheduled] = yield* queued.getScheduledNotifications;

      expect(scheduled).toMatchObject({
        id: "integration-block-notify",
        payload: {
          installId: "install_1",
          memberId: "m1",
          text: "Deployed",
          link: "https://deploys.example.com/1",
        },
      });
      expect(scheduled?.payload).not.toHaveProperty("blockId", expect.anything());
    }).pipe(Effect.provide(NotifierTestLayer)),
  );
});
