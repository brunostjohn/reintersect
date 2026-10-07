import type { ApplyDeliveryOptions } from "#connect/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  Array,
  Deferred,
  Effect,
  Fiber,
  FiberMap,
  Layer,
  Order,
  Queue,
  Ref,
  Schedule,
  Stream,
  TestClock,
} from "effect";
import { ConnectDrainLive, makeLaneRunner, startReadyLanes } from "#connect/drain";
import { acquireLaneLease } from "#connect/lease";
import {
  AppliedCalls,
  appliedCalls,
  connectTestLayer,
  deliveryStates,
  insertDeliveries,
  OTHER_OWNER,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ApplyOutcome, CONNECT_LANE_BATCH, ConnectAppliers, ConnectWake } from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const OWNER = "this-host:1:xyz";

const BACKFILL = Array.makeBy(CONNECT_LANE_BATCH + 2, (index) => ({
  sourceRowId: `backfill-${index}`,
}));

const setup = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* seedConnection;
});

const targetLease = Effect.flatMap(PrismaService, (db) =>
  db.connectLaneLease.findUnique({ where: { peerId: TARGET_PEER_ID } }),
);

const waitForState = (peerId: string, state: string) =>
  deliveryStates(peerId).pipe(
    Effect.repeat({
      schedule: Schedule.spaced("25 millis"),
      until: (rows) => Array.every(rows, (row) => row.state === state),
      times: 200,
    }),
  );

const statesOf = (peerId: string) =>
  Effect.map(deliveryStates(peerId), (rows) => Array.map(rows, ({ state }) => state));

const drainOnce = Effect.gen(function* () {
  const runner = yield* makeLaneRunner(OWNER);

  yield* startReadyLanes(runner);
  yield* FiberMap.awaitEmpty(runner.lanes);
}).pipe(Effect.scoped);

const gatedAppliers = Effect.gen(function* () {
  const calls = yield* AppliedCalls;
  const entered = yield* Deferred.make<void>();
  const gate = yield* Deferred.make<void>();

  const record = (kind: string, { delivery }: ApplyDeliveryOptions) =>
    Ref.update(calls, Array.append(`${kind}:${delivery.sourceRowId}`)).pipe(
      Effect.as(ApplyOutcome.delivered()),
    );

  return {
    entered,
    gate,
    appliers: {
      reintersect: {
        apply: (options: ApplyDeliveryOptions) =>
          Deferred.succeed(entered, undefined).pipe(
            Effect.zipRight(Deferred.await(gate)),
            Effect.zipRight(record("reintersect", options)),
          ),
      },
      slack: { apply: (options: ApplyDeliveryOptions) => record("slack", options) },
      discord: { apply: (options: ApplyDeliveryOptions) => record("discord", options) },
    },
  };
});

describe("startReadyLanes", () => {
  it.effect("drains every ready lane", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "delivered-2" }]);
      yield* drainOnce;

      const calls = yield* appliedCalls;
      const lease = yield* targetLease;

      expect(Array.sort(calls, Order.string)).toEqual([
        "reintersect:delivered-1",
        "slack:delivered-2",
      ]);
      expect(lease).toBeNull();
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("does not select paused or inactive peers", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { pausedUntil: new Date(NOW + 60_000) },
      });
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "paused" },
      });
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "delivered-2" }]);
      yield* drainOnce;

      const calls = yield* appliedCalls;

      expect(calls).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("skips lanes leased by another owner", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* acquireLaneLease({ peerId: TARGET_PEER_ID, owner: OTHER_OWNER });
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* drainOnce;

      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const lease = yield* targetLease;

      expect(calls).toEqual([]);
      expect(rows[0]?.state).toBe("pending");
      expect(lease?.owner).toBe(OTHER_OWNER);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("a blocked lane does not delay another and later drains across batches", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const runner = yield* makeLaneRunner(OWNER);

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, BACKFILL);
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "live-reply" }]);

      const [backfillLane, replyLane] = yield* startReadyLanes(runner).pipe(
        Effect.provideService(ConnectAppliers, appliers),
      );

      yield* Deferred.await(entered);
      yield* Fiber.await(replyLane);

      const callsWhileBlocked = yield* appliedCalls;
      const replyStates = yield* statesOf(SLACK_PEER_ID);
      const blockedStates = yield* statesOf(TARGET_PEER_ID);
      const blockedLease = yield* targetLease;

      expect(callsWhileBlocked).toEqual(["slack:live-reply"]);
      expect(replyStates).toEqual(["delivered"]);
      expect(blockedStates).toEqual(Array.replicate("pending", BACKFILL.length));
      expect(blockedLease?.owner).toBe(OWNER);

      yield* Deferred.succeed(gate, undefined);
      yield* Fiber.await(backfillLane);

      const calls = yield* appliedCalls;
      const drainedStates = yield* statesOf(TARGET_PEER_ID);
      const releasedLease = yield* targetLease;

      expect(calls).toEqual([
        "slack:live-reply",
        ...Array.map(BACKFILL, ({ sourceRowId }) => `reintersect:${sourceRowId}`),
      ]);
      expect(drainedStates).toEqual(Array.replicate("delivered", BACKFILL.length));
      expect(releasedLease).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("does not start a lane again while it is running", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const runner = yield* makeLaneRunner(OWNER);

      const pass = startReadyLanes(runner).pipe(Effect.provideService(ConnectAppliers, appliers));

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* pass;
      yield* Deferred.await(entered);
      yield* pass;

      const running = yield* FiberMap.size(runner.lanes);
      const heldLease = yield* targetLease;

      expect(running).toBe(1);
      expect(heldLease?.owner).toBe(OWNER);

      yield* Deferred.succeed(gate, undefined);
      yield* FiberMap.awaitEmpty(runner.lanes);

      const calls = yield* appliedCalls;
      const rows = yield* statesOf(TARGET_PEER_ID);
      const releasedLease = yield* targetLease;

      expect(calls).toEqual(["reintersect:delivered-1"]);
      expect(rows).toEqual(["delivered"]);
      expect(releasedLease).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );
});

describe("ConnectDrainLive", () => {
  it.live("drains at startup and again on a wake signal", () =>
    Effect.gen(function* () {
      const wakes = yield* Queue.unbounded<void>();

      yield* seedConnection;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* Layer.build(
        ConnectDrainLive.pipe(
          Layer.provide(Layer.succeed(ConnectWake, { signals: Stream.fromQueue(wakes) })),
        ),
      );
      yield* waitForState(TARGET_PEER_ID, "delivered");
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-2" }]);
      yield* Queue.offer(wakes, undefined);
      yield* waitForState(TARGET_PEER_ID, "delivered");

      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const calls = yield* appliedCalls;

      expect(Array.map(rows, ({ state }) => state)).toEqual(["delivered", "delivered"]);
      expect(calls).toEqual(["reintersect:delivered-1", "reintersect:delivered-2"]);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );
});
