import type { ConnectSlackEventPayload } from "@reintersect/database";
import type { ChatEventRoute } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Deferred, Effect, Option, Ref, TestClock } from "effect";
import { RedisClientService } from "#services/redis";
import { ingestChatEvent } from "./chatIngest";
import { makeChatTestDatabase } from "./chatTestDatabase";
import { CONNECT_WAKE_CHANNEL } from "./wake";

const NOW_MS = Date.parse("2026-10-04T12:00:00.000Z");

const ROUTE: ChatEventRoute = {
  op: "insert",
  objectKind: "post",
  sourceRowId: "1790596800.000100",
  sourceRootId: "1790596800.000100",
};

const PAYLOAD: ConnectSlackEventPayload = {
  type: "event_callback",
  team_id: "T0ACME",
  api_app_id: "A0CONNECT",
  event_id: "Ev01",
  event_time: NOW_MS / 1000,
  event: { type: "message", channel: "C0GENERAL", ts: "1790596800.000100" },
};

const seededDatabase = () =>
  makeChatTestDatabase({
    installations: [
      { id: "inst_1", status: "active", revokedAt: null },
      { id: "inst_2", status: "active", revokedAt: null },
    ],
    peers: [
      {
        id: "slack_1",
        connectionId: "conn_1",
        kind: "slack",
        status: "active",
        chatInstallationId: "inst_1",
        chatChannelId: "C0GENERAL",
      },
      {
        id: "discord_1",
        connectionId: "conn_2",
        kind: "discord",
        status: "active",
        chatInstallationId: "inst_1",
        chatChannelId: "C0GENERAL",
      },
      { id: "host_1", connectionId: "conn_1", kind: "reintersect", status: "active" },
      { id: "guest_1", connectionId: "conn_1", kind: "reintersect", status: "paused" },
      { id: "gone_1", connectionId: "conn_1", kind: "reintersect", status: "disconnected" },
      { id: "host_2", connectionId: "conn_2", kind: "reintersect", status: "active" },
    ],
  });

interface IngestOverrides {
  readonly eventId?: string;
  readonly channelId?: string;
  readonly revoke?: string;
}

const ingest = (overrides: IngestOverrides = {}) =>
  ingestChatEvent({
    provider: "slack",
    installationIds: ["inst_1", "inst_2"],
    eventId: overrides.eventId ?? "Ev01",
    channelId: Option.some(overrides.channelId ?? "C0GENERAL"),
    route: Option.some(ROUTE),
    payload: PAYLOAD,
    revokeReason: Option.fromNullable(overrides.revoke),
  });

interface WakeProbeOptions {
  readonly queuedAtWake: () => number;
  readonly wakes: Ref.Ref<ReadonlyArray<string>>;
  readonly woken: Deferred.Deferred<number>;
}

const withWakeProbe =
  ({ queuedAtWake, wakes, woken }: WakeProbeOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, RedisClientService, {
      getConnection: {
        publish: (channel: string) =>
          Effect.runPromise(
            Ref.update(wakes, Array.append(channel)).pipe(
              Effect.zipRight(Deferred.succeed(woken, queuedAtWake())),
              Effect.as(1),
            ),
          ),
      },
    } as never);

const settle = Effect.forEach(Array.range(1, 20), () => Effect.yieldNow(), { discard: true });

describe("ingestChatEvent", () => {
  it.effect("fans a channel event out to every receiving Reintersect peer of that provider", () => {
    const database = seededDatabase();

    return Effect.gen(function* () {
      expect(yield* ingest()).toBe("accepted");
      expect(database.state.events).toStrictEqual([
        { id: "Ev01", provider: "slack", installationId: "inst_1", payload: PAYLOAD },
      ]);
      expect(database.state.deliveries).toStrictEqual(
        ["host_1", "guest_1"].map((targetPeerId) => ({
          ...ROUTE,
          connectionId: "conn_1",
          sourcePeerId: "slack_1",
          targetPeerId,
          externalEventId: "Ev01",
        })),
      );
    }).pipe(Effect.provide(database.layer));
  });

  it.effect("reports a repeated event id as a duplicate and fans nothing out again", () => {
    const database = seededDatabase();

    return Effect.gen(function* () {
      yield* ingest();

      expect(yield* ingest()).toBe("duplicate");
      expect(database.state.events).toHaveLength(1);
      expect(database.state.deliveries).toHaveLength(2);
    }).pipe(Effect.provide(database.layer));
  });

  it.effect("keeps the dedupe row without its payload when no peer listens on the channel", () => {
    const database = seededDatabase();

    return Effect.gen(function* () {
      expect(yield* ingest({ eventId: "Ev02", channelId: "C0QUIET" })).toBe("accepted");
      expect(database.state.events).toStrictEqual([
        { id: "Ev02", provider: "slack", installationId: "inst_1", payload: undefined },
      ]);
      expect(database.state.deliveries).toStrictEqual([]);
    }).pipe(Effect.provide(database.layer));
  });

  it.effect("wakes the Connect drain once its deliveries are written", () => {
    const database = seededDatabase();

    return Effect.gen(function* () {
      const wakes = yield* Ref.make<ReadonlyArray<string>>([]);
      const woken = yield* Deferred.make<number>();

      yield* ingest().pipe(
        withWakeProbe({ queuedAtWake: () => database.state.deliveries.length, wakes, woken }),
      );

      expect(yield* Deferred.await(woken)).toBe(2);
      expect(yield* Ref.get(wakes)).toStrictEqual([CONNECT_WAKE_CHANNEL]);
    }).pipe(Effect.provide(database.layer));
  });

  it.effect("wakes nothing for a duplicate or an event that queues no delivery", () => {
    const database = seededDatabase();

    return Effect.gen(function* () {
      const wakes = yield* Ref.make<ReadonlyArray<string>>([]);
      const woken = yield* Deferred.make<number>();

      const probe = withWakeProbe({
        queuedAtWake: () => database.state.deliveries.length,
        wakes,
        woken,
      });

      yield* ingest().pipe(probe);
      yield* Deferred.await(woken);
      yield* ingest().pipe(probe);
      yield* ingest({ eventId: "Ev02", channelId: "C0QUIET" }).pipe(probe);
      yield* settle;

      expect(yield* Ref.get(wakes)).toStrictEqual([CONNECT_WAKE_CHANNEL]);
    }).pipe(Effect.provide(database.layer));
  });

  it.effect(
    "revokes every installation and pauses its live peers when a revoke reason is given",
    () => {
      const database = seededDatabase();

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);

        expect(yield* ingest({ eventId: "Ev03", revoke: "app_uninstalled" })).toBe("accepted");
        expect(database.state.installations.map(({ status }) => status)).toStrictEqual([
          "revoked",
          "revoked",
        ]);
        expect(database.state.secrets).toStrictEqual([]);
        expect(database.state.peers.find(({ id }) => id === "slack_1")).toMatchObject({
          status: "paused",
          statusReason: "app_uninstalled",
        });
      }).pipe(Effect.provide(database.layer));
    },
  );
});
