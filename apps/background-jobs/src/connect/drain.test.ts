import type { ApplyDeliveryError, ApplyDeliveryOptions, LaneOrigin } from "#connect/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  Array,
  Clock,
  Deferred,
  Duration,
  Effect,
  Fiber,
  FiberMap,
  HashMap,
  Layer,
  Option,
  Order,
  Queue,
  Ref,
  Schedule,
  Stream,
  TestClock,
} from "effect";
import {
  ConnectDrainLive,
  ConnectWakePollOnly,
  makeLaneRunner,
  startReadyLanes,
} from "#connect/drain";
import { acquireLaneLease } from "#connect/lease";
import {
  AppliedCalls,
  appliedCalls,
  CONNECTION_ID,
  connectTestLayer,
  deliveryStates,
  insertDeliveries,
  loadPeer,
  OTHER_OWNER,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import {
  ApplyOutcome,
  CONNECT_DRAIN_POLL_INTERVAL,
  CONNECT_LANE_BATCH,
  CONNECT_RESUME_SLACK,
  ConnectAppliers,
  ConnectApplyRateLimitedError,
  ConnectApplyRetryableError,
  ConnectWake,
} from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const OWNER = "this-host:1:xyz";
const DISCORD_PEER_ID = "connect-test-discord";
const BURST_SIZE = 30;
const RETRY_AFTER = Duration.seconds(2);

const BURST = Array.makeBy(BURST_SIZE, (index) => ({
  sourceRowId: `delivered-${String(index).padStart(2, "0")}`,
}));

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

const seedDiscordPeer = Effect.flatMap(PrismaService, (db) =>
  db.teamConnectionPeer.create({
    data: {
      id: DISCORD_PEER_ID,
      connectionId: CONNECTION_ID,
      kind: "discord",
      role: "peer",
      status: "active",
      chatChannelId: "D123",
      displayName: "#general",
    },
  }),
);

const failingOnce = (sourceRowId: string, failure: ApplyDeliveryError) =>
  Effect.gen(function* () {
    const calls = yield* AppliedCalls;
    const applied = yield* Queue.unbounded<string>();
    const failed = yield* Ref.make(false);

    const applier = {
      apply: ({ delivery }: ApplyDeliveryOptions) =>
        Effect.gen(function* () {
          yield* Ref.update(calls, Array.append(delivery.sourceRowId));
          yield* Queue.offer(applied, delivery.sourceRowId);

          const fails =
            delivery.sourceRowId === sourceRowId && !(yield* Ref.getAndSet(failed, true));

          return yield* Effect.if(fails, {
            onTrue: () => Effect.fail(failure),
            onFalse: () => Effect.succeed(ApplyOutcome.delivered()),
          });
        }),
    };

    return { applied, appliers: { reintersect: applier, slack: applier, discord: applier } };
  });

const reportingAppliers = failingOnce("never", new ConnectApplyRetryableError({ code: "unused" }));

const laneIdle = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) => db.connectLaneLease.findUnique({ where: { peerId } })).pipe(
    Effect.repeat({ until: (lease) => lease === null }),
  );

const pauseLeft = (peerId: string) =>
  Effect.gen(function* () {
    const peer = yield* loadPeer(peerId);
    const now = yield* Clock.currentTimeMillis;

    return Duration.sum(
      Duration.millis((peer.pausedUntil?.getTime() ?? now) - now),
      CONNECT_RESUME_SLACK,
    );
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

describe("lanes under wakes", () => {
  it.effect("delivers a row that commits while its lane is busy without another pass", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const runner = yield* makeLaneRunner(OWNER);

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* startReadyLanes(runner, "wake").pipe(Effect.provideService(ConnectAppliers, appliers));
      yield* Deferred.await(entered);
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-2" }]);
      yield* Deferred.succeed(gate, undefined);
      yield* FiberMap.awaitEmpty(runner.lanes);

      const calls = yield* appliedCalls;
      const rows = yield* statesOf(TARGET_PEER_ID);
      const lease = yield* targetLease;

      expect(calls).toEqual(["reintersect:delivered-1", "reintersect:delivered-2"]);
      expect(rows).toEqual(["delivered", "delivered"]);
      expect(lease).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("re-arms a running lane when a wake finds it busy", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const runner = yield* makeLaneRunner(OWNER);

      const pass = (origin: LaneOrigin) =>
        startReadyLanes(runner, origin).pipe(Effect.provideService(ConnectAppliers, appliers));

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);

      const first = yield* pass("poll");

      yield* Deferred.await(entered);

      const second = yield* pass("wake");
      const busy = yield* Ref.get(runner.running);

      expect(first).toHaveLength(1);
      expect(second).toEqual([]);
      expect(HashMap.get(busy, TARGET_PEER_ID)).toEqual(Option.some(Option.some("wake")));

      yield* Deferred.succeed(gate, undefined);
      yield* FiberMap.awaitEmpty(runner.lanes);

      const idle = yield* Ref.get(runner.running);
      const calls = yield* appliedCalls;
      const lease = yield* targetLease;

      expect(HashMap.size(idle)).toBe(0);
      expect(calls).toEqual(["reintersect:delivered-1"]);
      expect(lease).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("starts one lane when a wake and the timer pass at once", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const runner = yield* makeLaneRunner(OWNER);

      const pass = (origin: LaneOrigin) =>
        startReadyLanes(runner, origin).pipe(Effect.provideService(ConnectAppliers, appliers));

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const started = yield* Effect.all([pass("wake"), pass("poll")], {
        concurrency: "unbounded",
      });

      yield* Deferred.await(entered);

      const running = yield* FiberMap.size(runner.lanes);

      yield* Deferred.succeed(gate, undefined);
      yield* FiberMap.awaitEmpty(runner.lanes);

      const calls = yield* appliedCalls;

      expect(Array.flatten(started)).toHaveLength(1);
      expect(running).toBe(1);
      expect(calls).toEqual(["reintersect:delivered-1", "reintersect:delivered-2"]);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("delivers each row once when two workers are woken together", () =>
    Effect.gen(function* () {
      const here = yield* makeLaneRunner(OWNER);
      const there = yield* makeLaneRunner(OTHER_OWNER);

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
        { sourceRowId: "delivered-3" },
      ]);
      yield* Effect.all([startReadyLanes(here, "wake"), startReadyLanes(there, "wake")], {
        concurrency: "unbounded",
      });
      yield* FiberMap.awaitEmpty(here.lanes);
      yield* FiberMap.awaitEmpty(there.lanes);

      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const lease = yield* targetLease;

      expect(calls).toEqual([
        "reintersect:delivered-1",
        "reintersect:delivered-2",
        "reintersect:delivered-3",
      ]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["delivered", 1],
        ["delivered", 1],
        ["delivered", 1],
      ]);
      expect(lease).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("leaves a lane another worker is draining alone and lets that worker finish it", () =>
    Effect.gen(function* () {
      const { entered, gate, appliers } = yield* gatedAppliers;
      const here = yield* makeLaneRunner(OWNER);
      const there = yield* makeLaneRunner(OTHER_OWNER);

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
      ]);
      yield* startReadyLanes(here, "wake").pipe(Effect.provideService(ConnectAppliers, appliers));
      yield* Deferred.await(entered);
      yield* startReadyLanes(there, "wake");
      yield* FiberMap.awaitEmpty(there.lanes);

      const callsElsewhere = yield* appliedCalls;
      const heldLease = yield* targetLease;

      expect(callsElsewhere).toEqual([]);
      expect(heldLease?.owner).toBe(OWNER);

      yield* Deferred.succeed(gate, undefined);
      yield* FiberMap.awaitEmpty(here.lanes);

      const calls = yield* appliedCalls;

      expect(calls).toEqual(["reintersect:delivered-1", "reintersect:delivered-2"]);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("keeps the order across a retry and wakes itself when the backoff ends", () =>
    Effect.gen(function* () {
      const { appliers } = yield* failingOnce(
        "delivered-2",
        new ConnectApplyRetryableError({ code: "timeout" }),
      );
      const runner = yield* makeLaneRunner(OWNER);

      const pass = (origin: LaneOrigin) =>
        startReadyLanes(runner, origin).pipe(Effect.provideService(ConnectAppliers, appliers));

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
        { sourceRowId: "delivered-3" },
      ]);
      yield* pass("wake");
      yield* FiberMap.awaitEmpty(runner.lanes);

      const halted = yield* appliedCalls;
      const waiting = yield* statesOf(TARGET_PEER_ID);
      const backoff = yield* pauseLeft(TARGET_PEER_ID);

      expect(halted).toEqual(["delivered-1", "delivered-2"]);
      expect(waiting).toEqual(["delivered", "pending", "pending"]);

      yield* TestClock.adjust(backoff);
      yield* Queue.take(runner.resumed);
      yield* pass("resume");
      yield* FiberMap.awaitEmpty(runner.lanes);

      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(calls).toEqual(["delivered-1", "delivered-2", "delivered-2", "delivered-3"]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["delivered", 1],
        ["delivered", 2],
        ["delivered", 1],
      ]);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("keeps the order across a rate limit and wakes itself at Retry-After", () =>
    Effect.gen(function* () {
      const { appliers } = yield* failingOnce(
        "delivered-2",
        new ConnectApplyRateLimitedError({ retryAfterMs: Duration.toMillis(RETRY_AFTER) }),
      );
      const runner = yield* makeLaneRunner(OWNER);

      const pass = (origin: LaneOrigin) =>
        startReadyLanes(runner, origin).pipe(Effect.provideService(ConnectAppliers, appliers));

      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
        { sourceRowId: "delivered-3" },
      ]);
      yield* pass("wake");
      yield* FiberMap.awaitEmpty(runner.lanes);

      const halted = yield* appliedCalls;
      const peer = yield* loadPeer(SLACK_PEER_ID);

      expect(halted).toEqual(["delivered-1", "delivered-2"]);
      expect(peer.pausedUntil).toEqual(new Date(NOW + Duration.toMillis(RETRY_AFTER)));

      yield* TestClock.adjust(Duration.sum(RETRY_AFTER, CONNECT_RESUME_SLACK));
      yield* Queue.take(runner.resumed);
      yield* pass("resume");
      yield* FiberMap.awaitEmpty(runner.lanes);

      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(SLACK_PEER_ID);

      expect(calls).toEqual(["delivered-1", "delivered-2", "delivered-2", "delivered-3"]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["delivered", 1],
        ["delivered", 1],
        ["delivered", 1],
      ]);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("delivers a burst of 30 to Discord in order with no pause between rows", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* seedDiscordPeer;
      yield* insertDeliveries(DISCORD_PEER_ID, BURST);
      yield* drainOnce;

      const calls = yield* appliedCalls;
      const rows = yield* statesOf(DISCORD_PEER_ID);
      const elapsed = (yield* Clock.currentTimeMillis) - NOW;

      expect(calls).toEqual(Array.map(BURST, ({ sourceRowId }) => `discord:${sourceRowId}`));
      expect(rows).toEqual(Array.replicate("delivered", BURST_SIZE));
      expect(elapsed).toBe(0);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("delivers an edit and the message written after it in the same pass", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "delivered-edit", objectKind: "message", op: "update" },
        { sourceRowId: "delivered-new", objectKind: "message" },
      ]);
      yield* drainOnce;

      const calls = yield* appliedCalls;
      const elapsed = (yield* Clock.currentTimeMillis) - NOW;

      expect(calls).toEqual(["slack:delivered-edit", "slack:delivered-new"]);
      expect(elapsed).toBe(0);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

describe("ConnectDrainLive", () => {
  it.effect("delivers on a wake without the clock moving", () =>
    Effect.gen(function* () {
      const wakes = yield* Queue.unbounded<void>();
      const { applied, appliers } = yield* reportingAppliers;

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "boot-1" }]);
      yield* Layer.build(
        ConnectDrainLive.pipe(
          Layer.provide(Layer.succeed(ConnectWake, { signals: Stream.fromQueue(wakes) })),
          Layer.provide(Layer.succeed(ConnectAppliers, appliers)),
        ),
      );

      const booted = yield* Queue.take(applied);

      yield* laneIdle(TARGET_PEER_ID);
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "woken-2" }]);
      yield* Queue.offer(wakes, undefined);

      const woken = yield* Queue.take(applied);
      const elapsed = (yield* Clock.currentTimeMillis) - NOW;

      expect([booted, woken]).toEqual(["boot-1", "woken-2"]);
      expect(elapsed).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("still delivers on the timer when the wake is lost", () =>
    Effect.gen(function* () {
      const { applied, appliers } = yield* reportingAppliers;

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "boot-1" }]);
      yield* Layer.build(
        ConnectDrainLive.pipe(
          Layer.provide(ConnectWakePollOnly),
          Layer.provide(Layer.succeed(ConnectAppliers, appliers)),
        ),
      );
      yield* Queue.take(applied);
      yield* laneIdle(TARGET_PEER_ID);
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "timer-2" }]);

      const unseen = yield* statesOf(TARGET_PEER_ID);

      yield* TestClock.adjust(Duration.times(CONNECT_DRAIN_POLL_INTERVAL, 2));

      const timed = yield* Queue.take(applied);

      expect(unseen).toEqual(["delivered", "pending"]);
      expect(timed).toBe("timer-2");
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

  it.effect("wakes a rate-limited lane when its pause ends, before the next tick", () =>
    Effect.gen(function* () {
      const { applied, appliers } = yield* failingOnce(
        "limited-2",
        new ConnectApplyRateLimitedError({ retryAfterMs: Duration.toMillis(RETRY_AFTER) }),
      );

      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "sent-1" },
        { sourceRowId: "limited-2" },
        { sourceRowId: "sent-3" },
      ]);
      yield* Layer.build(
        ConnectDrainLive.pipe(
          Layer.provide(ConnectWakePollOnly),
          Layer.provide(Layer.succeed(ConnectAppliers, appliers)),
        ),
      );

      const refused = yield* Queue.takeN(applied, 2);

      yield* laneIdle(SLACK_PEER_ID);

      const pause = yield* pauseLeft(SLACK_PEER_ID);

      yield* TestClock.adjust(pause);

      const resumed = yield* Queue.takeN(applied, 2);
      const elapsed = (yield* Clock.currentTimeMillis) - NOW;

      expect(Array.fromIterable(refused)).toEqual(["sent-1", "limited-2"]);
      expect(Array.fromIterable(resumed)).toEqual(["limited-2", "sent-3"]);
      expect(elapsed).toBeLessThan(0.8 * Duration.toMillis(CONNECT_DRAIN_POLL_INTERVAL));
    }).pipe(Effect.scoped, Effect.provide(connectTestLayer)),
  );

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
