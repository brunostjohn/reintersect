import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import {
  CONNECTION_ID,
  connectTestLayer,
  deliveryStates,
  HOST_PEER_ID,
  insertDeliveries,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectLapseRevoke } from "#jobs/connectLapseRevoke";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  connectTestLayer,
  Layer.succeed(Slack, Slack.make(makeSlackStub())),
  AgentEnvironmentEncryption.Default.pipe(
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
        ),
      ),
    ),
  ),
);

const minutesFromNow = (minutes: number) => new Date(NOW + minutes * 60_000);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.teamConnection.update({
    where: { id: CONNECTION_ID },
    data: { createdByMemberId: BRUNO_MEMBER_ID },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: TARGET_PEER_ID },
    data: { status: "paused", statusReason: "token_revoked", pausedUntil: minutesFromNow(-1) },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: HOST_PEER_ID },
    data: {
      status: "paused",
      statusReason: "subscription_lapsed",
      pausedUntil: minutesFromNow(-1),
    },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: SLACK_PEER_ID },
    data: { status: "paused", statusReason: "token_revoked", pausedUntil: minutesFromNow(60) },
  });
  yield* insertDeliveries(TARGET_PEER_ID, [
    { sourceRowId: "pending-1" },
    { sourceRowId: "pending-2" },
  ]);
  yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "pending-slack" }]);
});

const disconnectedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "circle_connection_disconnected");
});

describe("ConnectLapseRevoke", () => {
  it.effect("revokes a peer whose 30-day pause ran out and cancels its pending rows", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());

      const target = yield* loadPeer(TARGET_PEER_ID);
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(target).toMatchObject({ status: "revoked", pausedUntil: null });
      expect(Array.map(rows, ({ state }) => state)).toEqual(["cancelled", "cancelled"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the host and peers still inside their pause window untouched", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());

      const host = yield* loadPeer(HOST_PEER_ID);
      const slack = yield* loadPeer(SLACK_PEER_ID);
      const slackRows = yield* deliveryStates(SLACK_PEER_ID);

      expect(host.status, "the host circle stays live").toBe("paused");
      expect(slack.status).toBe("paused");
      expect(Array.map(slackRows, ({ state }) => state)).toEqual(["pending"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures the disconnect once across repeated runs", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());
      yield* ConnectLapseRevoke.run({}, Option.none());

      const events = yield* disconnectedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        target_connection_id: CONNECTION_ID,
        by: "host",
        peer_kind: "reintersect",
        reason: "lapse",
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
