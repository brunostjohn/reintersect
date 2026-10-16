import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, Layer, Option, Queue, Stream } from "effect";
import { AppDevRelayBus } from "#services/apps/devRelay/bus";
import { appDevRelayRegistryKey } from "#services/apps/devRelay/constants";
import { AppDevRelayRegistry } from "#services/apps/devRelay/registry";
import { buildDevRelayHub, fakeDevServerSocket } from "#services/apps/devRelay/testFixtures";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "#testFixtures/redis/layer";

const INSTALL_ID = "install_dev_redis";

const claim = (replicaId: string, connectionId: string) => ({
  installId: INSTALL_ID,
  replicaId,
  connectionId,
});

const RedisInfrastructure = Layer.merge(AppDevRelayRegistry.Default, AppDevRelayBus.Default).pipe(
  Layer.provideMerge(RedisTestLayer),
);

describe("AppDevRelay over Redis", () => {
  it.scopedLive("claims, refreshes and releases only its own registry entry", () =>
    Effect.gen(function* () {
      const registry = yield* AppDevRelayRegistry;
      const redis = yield* RedisClientService;

      const first = yield* registry.claim(claim("replica_a", "connection_1"));
      const second = yield* registry.claim(claim("replica_b", "connection_2"));
      const staleRefresh = yield* registry.refresh(claim("replica_a", "connection_1"));
      const staleRelease = yield* registry.release(claim("replica_a", "connection_1"));
      const ttl = yield* Effect.promise(() =>
        redis.getConnection.ttl(appDevRelayRegistryKey(INSTALL_ID)),
      );
      const current = yield* registry.lookup(INSTALL_ID);
      const released = yield* registry.release(claim("replica_b", "connection_2"));
      const reclaimed = yield* registry.refresh(claim("replica_b", "connection_2"));

      expect(first).toEqual(Option.none());
      expect(second).toEqual(Option.some({ replicaId: "replica_a", connectionId: "connection_1" }));
      expect([staleRefresh, staleRelease, released, reclaimed]).toEqual([false, false, true, true]);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(45);
      expect(current).toEqual(
        Option.some({ replicaId: "replica_b", connectionId: "connection_2" }),
      );
    }).pipe(Effect.provide(RedisInfrastructure)),
  );

  it.scopedLive("publishes bus messages only to subscribed replicas and skips garbage", () =>
    Effect.gen(function* () {
      const bus = yield* AppDevRelayBus;
      const redis = yield* RedisClientService;

      const messages = yield* bus.subscribe("replica_a");
      const received = yield* messages.pipe(Stream.take(1), Stream.runCollect, Effect.fork);
      const raw = yield* redis.subscribe("reintersect:apps:dev-relay:replica:replica_a");

      yield* raw.publish("not json");

      const delivered = yield* bus.publish({
        replicaId: "replica_a",
        message: { _tag: "Evict", installId: INSTALL_ID, connectionId: "connection_1" },
      });
      const unheard = yield* bus.publish({
        replicaId: "replica_missing",
        message: { _tag: "Evict", installId: INSTALL_ID, connectionId: "connection_1" },
      });

      expect([delivered, unheard]).toEqual([1, 0]);
      expect([...(yield* Fiber.join(received))]).toEqual([
        { _tag: "Evict", installId: INSTALL_ID, connectionId: "connection_1" },
      ]);
    }).pipe(Effect.provide(RedisInfrastructure)),
  );

  it.scopedLive("routes a delivery to the replica holding the socket", () =>
    Effect.gen(function* () {
      const infrastructure = Layer.merge(AppDevRelayRegistry.Default, AppDevRelayBus.Default).pipe(
        Layer.provide(RedisTestLayer),
      );
      const holder = yield* buildDevRelayHub(infrastructure);
      const caller = yield* buildDevRelayHub(infrastructure);
      const socket = yield* fakeDevServerSocket;
      const connection = yield* holder.attach({
        installId: INSTALL_ID,
        connectionId: "connection_1",
        send: socket.send,
      });

      const delivery = yield* caller
        .deliver({
          installId: INSTALL_ID,
          deliveryId: "delivery_1",
          headers: { "webhook-id": "delivery_1" },
          body: "{}",
          timeout: Duration.seconds(5),
        })
        .pipe(Effect.fork);
      const frame = yield* Queue.take(socket.frames);

      yield* connection.resolve({
        kind: "response",
        deliveryId: frame.deliveryId,
        status: 202,
        headers: {},
        body: "",
      });

      expect(yield* Fiber.join(delivery)).toEqual({ status: 202, body: "" });
    }),
  );
});
