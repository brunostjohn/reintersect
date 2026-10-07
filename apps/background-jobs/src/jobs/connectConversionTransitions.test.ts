import { describe, expect, it } from "@effect/vitest";
import { PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Array, Duration, Effect, Layer, Option, TestClock } from "effect";
import {
  CONNECTION_ID,
  connectTestLayer,
  deliveryStates,
  insertDeliveries,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectConversionTransitions } from "#jobs/connectConversionTransitions";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const testLayer = Layer.mergeAll(connectTestLayer, NotificationsTestLayer);

const afterNow = (duration: Duration.Duration) => new Date(NOW + Duration.toMillis(duration));

const setup = (transitionEndsAt: Date) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* TestClock.setTime(NOW);
    yield* seedConnection;
    yield* db.teamConnectionPeer.update({
      where: { id: TARGET_PEER_ID },
      data: {
        organizationId: SANDBOX_ORG_ID,
        convertedFromPeerId: SLACK_PEER_ID,
        transitionEndsAt,
      },
    });
    yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "pending-converted" }]);
    yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "pending-slack" }]);
  });

const settle = ConnectConversionTransitions.run({}, Option.none());

const reminderKeys = Effect.gen(function* () {
  const notifications = yield* NotificationsTest;

  const scheduled = yield* notifications.getScheduledNotifications;

  return Array.dedupe(
    Array.filterMap(scheduled, ({ id, idempotencyKey }) =>
      Option.liftPredicate(idempotencyKey, () => id === "connect-conversion-reminder"),
    ),
  );
});

const chosenEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "connect_conversion_path_chosen");
});

describe("ConnectConversionTransitions", () => {
  it.effect("keeps the conversation in Slack once the deadline passes without a choice", () =>
    Effect.gen(function* () {
      yield* setup(afterNow(Duration.minutes(-1)));
      yield* settle;
      yield* settle;

      expect(yield* loadPeer(TARGET_PEER_ID)).toMatchObject({
        status: "disconnected",
        statusReason: "transition_expired",
        transitionEndsAt: null,
        disconnectedAt: new Date(NOW),
      });
      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({ status: "active" });
      expect(Array.map(yield* deliveryStates(TARGET_PEER_ID), ({ state }) => state)).toEqual([
        "cancelled",
      ]);
      expect(Array.map(yield* deliveryStates(SLACK_PEER_ID), ({ state }) => state)).toEqual([
        "pending",
      ]);
      expect(yield* chosenEvents).toMatchObject([
        {
          properties: {
            target_connection_id: CONNECTION_ID,
            provider: "slack",
            choice: "stay",
            by: "deadline",
          },
        },
      ]);
      expect(yield* reminderKeys).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("drops a transition whose Slack peer already ended and keeps the copy syncing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup(afterNow(Duration.days(3)));
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "disconnected", statusReason: "disconnected_by_host" },
      });
      yield* settle;

      expect(yield* loadPeer(TARGET_PEER_ID)).toMatchObject({
        status: "active",
        transitionEndsAt: null,
      });
      expect(yield* chosenEvents).toStrictEqual([]);
      expect(yield* reminderKeys).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reminds once for the last week and once for the last day", () =>
    Effect.gen(function* () {
      yield* setup(afterNow(Duration.days(8)));
      yield* settle;

      expect(yield* reminderKeys).toStrictEqual([]);

      yield* TestClock.adjust(Duration.days(2));
      yield* settle;
      yield* TestClock.adjust(Duration.hours(1));
      yield* settle;

      expect(yield* reminderKeys).toStrictEqual([`${TARGET_PEER_ID}-7d`]);

      yield* TestClock.adjust(Duration.days(5));
      yield* settle;
      yield* settle;

      expect(yield* reminderKeys).toStrictEqual([`${TARGET_PEER_ID}-7d`, `${TARGET_PEER_ID}-1d`]);
      expect(yield* loadPeer(TARGET_PEER_ID)).toMatchObject({ status: "active" });
      expect(yield* chosenEvents).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
