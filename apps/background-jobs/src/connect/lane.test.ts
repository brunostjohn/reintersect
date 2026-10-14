import type { ApplyDeliveryError, ApplyDeliveryOptions } from "#connect/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CONNECT_PEER_PAUSE } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Duration, Effect, Ref, TestClock } from "effect";
import { drainLane } from "#connect/lane";
import { acquireLaneLease } from "#connect/lease";
import {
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
  CONNECT_ECHO_UNCONFIRMED_CODE,
  CONNECT_LANE_LEASE,
  CONNECT_MAX_ATTEMPTS,
  CONNECT_RETRY_BASE,
  CONNECT_RETRY_CAP,
  ConnectAppliers,
  ConnectApplyPeerTerminalError,
  ConnectApplyRetryableError,
  LaneOutcome,
} from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const OWNER = "this-host:1:xyz";
const LEASE_SECONDS = Duration.toSeconds(CONNECT_LANE_LEASE);

const secondsAgo = (seconds: number) => new Date(NOW - seconds * 1000);

const setup = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* seedConnection;
});

const deadLetteredEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "connect_delivery_dead_lettered");
});

const drain = (peerId: string) =>
  Effect.gen(function* () {
    yield* acquireLaneLease({ peerId, owner: OWNER });

    const targetPeer = yield* loadPeer(peerId);

    return yield* drainLane({ targetPeer, owner: OWNER });
  });

const scriptedRow = (
  sourceRowId: string,
  effect: Effect.Effect<ApplyOutcome, ApplyDeliveryError>,
) => {
  const applier = {
    apply: ({ delivery }: ApplyDeliveryOptions) =>
      Effect.if(delivery.sourceRowId === sourceRowId, {
        onTrue: () => effect,
        onFalse: () => Effect.succeed(ApplyOutcome.delivered()),
      }),
  };

  return { reintersect: applier, slack: applier, discord: applier };
};

const attemptsOf = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findMany({
      where: { targetPeerId: peerId },
      orderBy: { id: "asc" },
      select: { state: true, attempts: true, attemptStartedAt: true, lastErrorCode: true },
    }),
  );

describe("drainLane", () => {
  it.effect("applies pending rows in id order and records the skip reason", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1", createdAt: secondsAgo(3) },
        { sourceRowId: "skipped-2" },
        { sourceRowId: "delivered-3" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.drained({ processed: 3 }));
      expect(calls).toEqual([
        "reintersect:delivered-1",
        "reintersect:skipped-2",
        "reintersect:delivered-3",
      ]);
      expect(
        Array.map(rows, ({ state, attempts, lastErrorCode }) => [state, attempts, lastErrorCode]),
      ).toEqual([
        ["delivered", 1, null],
        ["skipped", 1, "source_missing"],
        ["delivered", 1, null],
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("dispatches by target peer kind", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "delivered-1" }]);
      yield* drain(SLACK_PEER_ID);

      const calls = yield* appliedCalls;

      expect(calls).toEqual(["slack:delivered-1"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("pauses the lane on a retryable head and leaves later rows pending", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "retryable-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const calls = yield* appliedCalls;
      const rows = yield* attemptsOf(TARGET_PEER_ID);
      const peer = yield* loadPeer(TARGET_PEER_ID);
      const pauseMs = (peer.pausedUntil?.getTime() ?? 0) - NOW;

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "retryable" }));
      expect(calls).toEqual(["reintersect:retryable-1"]);
      expect(rows).toEqual([
        { state: "pending", attempts: 1, attemptStartedAt: null, lastErrorCode: "timeout" },
        { state: "pending", attempts: 0, attemptStartedAt: null, lastErrorCode: null },
      ]);
      expect(pauseMs).toBeGreaterThanOrEqual(3200);
      expect(pauseMs).toBeLessThanOrEqual(4800);
      expect(peer.status).toBe("active");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect(
    "keeps a Slack insert's attempt after an ambiguous failure and retries on the backoff",
    () =>
      Effect.gen(function* () {
        yield* setup;
        yield* insertDeliveries(SLACK_PEER_ID, [
          { sourceRowId: "retryable-1" },
          { sourceRowId: "delivered-2" },
        ]);

        const outcome = yield* drain(SLACK_PEER_ID);
        const rows = yield* attemptsOf(SLACK_PEER_ID);
        const peer = yield* loadPeer(SLACK_PEER_ID);
        const pauseMs = (peer.pausedUntil?.getTime() ?? 0) - NOW;

        expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "retryable" }));
        expect(rows[0]).toEqual({
          state: "pending",
          attempts: 1,
          attemptStartedAt: new Date(NOW),
          lastErrorCode: "timeout",
        });
        expect(pauseMs).toBeGreaterThanOrEqual(3200);
        expect(pauseMs).toBeLessThanOrEqual(4800);
      }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("holds a Slack card for the lease after an ambiguous failure", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "retryable-1", objectKind: "call" }]);
      yield* drain(SLACK_PEER_ID);

      const rows = yield* attemptsOf(SLACK_PEER_ID);
      const peer = yield* loadPeer(SLACK_PEER_ID);

      expect(rows[0]?.attemptStartedAt).toEqual(new Date(NOW));
      expect(peer.pausedUntil?.getTime()).toBeGreaterThanOrEqual(
        NOW + Duration.toMillis(CONNECT_LANE_LEASE),
      );
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("holds for the lease when the platform could not confirm the echo", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "unconfirmed-1" }]);
      yield* drain(SLACK_PEER_ID).pipe(
        Effect.provideService(
          ConnectAppliers,
          scriptedRow(
            "unconfirmed-1",
            Effect.fail(new ConnectApplyRetryableError({ code: CONNECT_ECHO_UNCONFIRMED_CODE })),
          ),
        ),
      );

      const rows = yield* attemptsOf(SLACK_PEER_ID);
      const peer = yield* loadPeer(SLACK_PEER_ID);

      expect(rows[0]).toMatchObject({
        attemptStartedAt: new Date(NOW),
        lastErrorCode: CONNECT_ECHO_UNCONFIRMED_CODE,
      });
      expect(peer.pausedUntil?.getTime()).toBeGreaterThanOrEqual(
        NOW + Duration.toMillis(CONNECT_LANE_LEASE),
      );
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect(
    "retries a recorded failure once its pause ends and hands over the earlier attempt",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const seen = yield* Ref.make<ReadonlyArray<Date | null>>([]);

        const applier = {
          apply: ({ delivery }: ApplyDeliveryOptions) =>
            Ref.update(seen, Array.append(delivery.attemptStartedAt)).pipe(
              Effect.as(ApplyOutcome.delivered()),
            ),
        };

        yield* setup;
        yield* db.teamConnectionPeer.update({
          where: { id: SLACK_PEER_ID },
          data: { pausedUntil: secondsAgo(1) },
        });
        yield* insertDeliveries(SLACK_PEER_ID, [
          { sourceRowId: "delivered-1", attempts: 1, attemptStartedAt: secondsAgo(5) },
        ]);

        const outcome = yield* drain(SLACK_PEER_ID).pipe(
          Effect.provideService(ConnectAppliers, {
            reintersect: applier,
            slack: applier,
            discord: applier,
          }),
        );
        const attempts = yield* Ref.get(seen);
        const rows = yield* deliveryStates(SLACK_PEER_ID);

        expect(outcome).toEqual(LaneOutcome.drained({ processed: 1 }));
        expect(attempts).toEqual([secondsAgo(5)]);
        expect(rows[0]).toMatchObject({ state: "delivered", attempts: 2 });
      }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("keeps the earliest attempt across a second ambiguous failure", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { pausedUntil: secondsAgo(1) },
      });
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "retryable-1", attempts: 1, attemptStartedAt: secondsAgo(5) },
      ]);
      yield* drain(SLACK_PEER_ID);

      const rows = yield* attemptsOf(SLACK_PEER_ID);

      expect(rows[0]).toEqual({
        state: "pending",
        attempts: 2,
        attemptStartedAt: secondsAgo(5),
        lastErrorCode: "timeout",
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("keeps the earlier attempt when its retry is rate limited", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { pausedUntil: secondsAgo(1) },
      });
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "rateLimited-1", attempts: 1, attemptStartedAt: secondsAgo(5) },
      ]);

      const outcome = yield* drain(SLACK_PEER_ID);
      const rows = yield* attemptsOf(SLACK_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "rateLimited" }));
      expect(rows[0]).toMatchObject({ attempts: 1, attemptStartedAt: secondsAgo(5) });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("waits out the lease on a claim that no failure recorded", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { pausedUntil: secondsAgo(120) },
      });
      yield* insertDeliveries(SLACK_PEER_ID, [
        { sourceRowId: "delivered-1", attempts: 1, attemptStartedAt: secondsAgo(60) },
      ]);

      const outcome = yield* drain(SLACK_PEER_ID);
      const calls = yield* appliedCalls;

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "attemptInFlight" }));
      expect(calls).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("caps the retry pause with jitter around the cap", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "retryable-1", attempts: 12 }]);
      yield* drain(TARGET_PEER_ID);

      const peer = yield* loadPeer(TARGET_PEER_ID);
      const pauseMs = (peer.pausedUntil?.getTime() ?? 0) - NOW;

      expect(pauseMs).toBeGreaterThanOrEqual(0.8 * Duration.toMillis(CONNECT_RETRY_CAP));
      expect(pauseMs).toBeLessThanOrEqual(1.2 * Duration.toMillis(CONNECT_RETRY_CAP));
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it("spreads the retries of one row over about six hours", () => {
    const budgetMs = Array.reduce(
      Array.range(1, CONNECT_MAX_ATTEMPTS - 1),
      0,
      (total, attempt) =>
        total +
        Math.min(
          Duration.toMillis(CONNECT_RETRY_CAP),
          2 ** attempt * Duration.toMillis(CONNECT_RETRY_BASE),
        ),
    );

    expect(budgetMs).toBeGreaterThanOrEqual(Duration.toMillis(Duration.hours(5.5)));
    expect(budgetMs).toBeLessThanOrEqual(Duration.toMillis(Duration.hours(6.5)));
  });

  it.effect("un-charges a rate-limited attempt and pauses for Retry-After", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "rateLimited-1", attempts: 2 },
        { sourceRowId: "delivered-2" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const peer = yield* loadPeer(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "rateLimited" }));
      expect(rows[0]).toEqual({
        sourceRowId: "rateLimited-1",
        state: "pending",
        attempts: 2,
        lastErrorCode: null,
      });
      expect(rows[1]?.state).toBe("pending");
      expect(peer.pausedUntil).toEqual(new Date(NOW + 20_000));
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("marks a row-terminal failure dead and continues", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "rowTerminal-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.drained({ processed: 2 }));
      expect(Array.map(rows, ({ state, lastErrorCode }) => [state, lastErrorCode])).toEqual([
        ["dead", "msg_too_long"],
        ["delivered", null],
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("captures one dead-letter event per dead row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnection.update({
        where: { id: CONNECTION_ID },
        data: { createdByMemberId: BRUNO_MEMBER_ID },
      });
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "rowTerminal-1" },
        { sourceRowId: "retryable-2", attempts: CONNECT_MAX_ATTEMPTS - 1 },
        { sourceRowId: "delivered-3" },
      ]);
      yield* drain(TARGET_PEER_ID);
      yield* drain(TARGET_PEER_ID);

      const events = yield* deadLetteredEvents;

      expect(Array.map(events, ({ properties }) => properties)).toEqual([
        expect.objectContaining({
          target_connection_id: CONNECTION_ID,
          peer_kind: "reintersect",
          reason: "msg_too_long",
        }),
        expect.objectContaining({
          target_connection_id: CONNECTION_ID,
          peer_kind: "reintersect",
          reason: "timeout",
        }),
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("skips the dead-letter capture when the connection has no creator", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "rowTerminal-1" }]);
      yield* drain(TARGET_PEER_ID);

      const events = yield* deadLetteredEvents;
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(events).toEqual([]);
      expect(rows[0]?.state).toBe("dead");
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("pauses the peer for 30 days on a peer-terminal failure", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "peerTerminal-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const peer = yield* loadPeer(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "peerTerminal" }));
      expect(Array.map(rows, ({ state }) => state)).toEqual(["pending", "pending"]);
      expect(peer.status).toBe("paused");
      expect(peer.statusReason).toBe("token_revoked");
      expect(peer.pausedUntil).toEqual(new Date(NOW + Duration.toMillis(CONNECT_PEER_PAUSE)));
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("never resurrects a peer the host disconnected during the apply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "revoked-1" }]);

      const disconnectThenFail = db.teamConnectionPeer
        .update({ where: { id: TARGET_PEER_ID }, data: { status: "disconnected" } })
        .pipe(
          Effect.orDie,
          Effect.zipRight(
            Effect.fail(new ConnectApplyPeerTerminalError({ code: "token_revoked" })),
          ),
        );
      const outcome = yield* drain(TARGET_PEER_ID).pipe(
        Effect.provideService(ConnectAppliers, scriptedRow("revoked-1", disconnectThenFail)),
      );
      const peer = yield* loadPeer(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "peerTerminal" }));
      expect(peer).toMatchObject({ status: "disconnected", statusReason: null, pausedUntil: null });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("leaves the pause clock of a peer paused during the apply alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const lapsedUntil = new Date(NOW + Duration.toMillis(CONNECT_PEER_PAUSE));

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "lapsed-1" }]);

      const lapseThenFail = db.teamConnectionPeer
        .update({
          where: { id: TARGET_PEER_ID },
          data: { status: "paused", pausedUntil: lapsedUntil },
        })
        .pipe(
          Effect.orDie,
          Effect.zipRight(Effect.fail(new ConnectApplyRetryableError({ code: "timeout" }))),
        );

      yield* drain(TARGET_PEER_ID).pipe(
        Effect.provideService(ConnectAppliers, scriptedRow("lapsed-1", lapseThenFail)),
      );

      const peer = yield* loadPeer(TARGET_PEER_ID);

      expect(peer).toMatchObject({ status: "paused", pausedUntil: lapsedUntil });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("marks a row dead once retries reach the attempt limit and continues", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "retryable-1", attempts: CONNECT_MAX_ATTEMPTS - 1 },
        { sourceRowId: "delivered-2", attempts: CONNECT_MAX_ATTEMPTS },
        { sourceRowId: "delivered-3" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);
      const peer = yield* loadPeer(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.drained({ processed: 3 }));
      expect(calls).toEqual(["reintersect:retryable-1", "reintersect:delivered-3"]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["dead", CONNECT_MAX_ATTEMPTS],
        ["dead", CONNECT_MAX_ATTEMPTS],
        ["delivered", 1],
      ]);
      expect(peer.pausedUntil).toBeNull();
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("retries an attempt older than the lease and waits on a fresh one", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        {
          sourceRowId: "delivered-1",
          attempts: 1,
          attemptStartedAt: secondsAgo(LEASE_SECONDS + 60),
        },
        { sourceRowId: "delivered-2", attempts: 1, attemptStartedAt: secondsAgo(60) },
        { sourceRowId: "delivered-3" },
      ]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 2, reason: "attemptInFlight" }));
      expect(calls).toEqual(["reintersect:delivered-1"]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["delivered", 2],
        ["pending", 1],
        ["pending", 0],
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("halts without applying when another worker claims the next row first", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const claimNextElsewhere = db.connectDelivery
        .updateMany({
          where: { targetPeerId: TARGET_PEER_ID, sourceRowId: "delivered-2" },
          data: { attemptStartedAt: new Date(NOW), attempts: 1 },
        })
        .pipe(Effect.orDie, Effect.as(ApplyOutcome.delivered()));
      const outcome = yield* drain(TARGET_PEER_ID).pipe(
        Effect.provideService(ConnectAppliers, scriptedRow("delivered-1", claimNextElsewhere)),
      );
      const rows = yield* attemptsOf(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 2, reason: "attemptInFlight" }));
      expect(rows[1]).toEqual({
        state: "pending",
        attempts: 1,
        attemptStartedAt: new Date(NOW),
        lastErrorCode: null,
      });
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("skips a lane whose peer is paused", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { pausedUntil: new Date(NOW + 60_000) },
      });
      yield* insertDeliveries(TARGET_PEER_ID, [{ sourceRowId: "delivered-1" }]);

      const outcome = yield* drain(TARGET_PEER_ID);
      const calls = yield* appliedCalls;

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 0, reason: "inactive" }));
      expect(calls).toEqual([]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("applies nothing when another worker holds the lease", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* acquireLaneLease({ peerId: TARGET_PEER_ID, owner: OTHER_OWNER });
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const targetPeer = yield* loadPeer(TARGET_PEER_ID);
      const outcome = yield* drainLane({ targetPeer, owner: OWNER });
      const calls = yield* appliedCalls;
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 1, reason: "leaseLost" }));
      expect(calls).toEqual([]);
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["pending", 0],
        ["pending", 0],
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("renews the lease before every row and stops once another worker takes it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* insertDeliveries(TARGET_PEER_ID, [
        { sourceRowId: "delivered-1" },
        { sourceRowId: "delivered-2" },
      ]);

      const loseLease = db.connectLaneLease
        .update({ where: { peerId: TARGET_PEER_ID }, data: { owner: OTHER_OWNER } })
        .pipe(Effect.orDie, Effect.as(ApplyOutcome.delivered()));
      const outcome = yield* drain(TARGET_PEER_ID).pipe(
        Effect.provideService(ConnectAppliers, scriptedRow("delivered-1", loseLease)),
      );
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(outcome).toEqual(LaneOutcome.halted({ processed: 2, reason: "leaseLost" }));
      expect(Array.map(rows, ({ state, attempts }) => [state, attempts])).toEqual([
        ["delivered", 1],
        ["pending", 0],
      ]);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});
