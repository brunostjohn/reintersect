import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Layer, Order, TestClock } from "effect";
import { StoryPresence, storyReplicasPresenceKey, storyViewsPresenceKey } from "./presence";

const TestLayer = StoryPresence.Default.pipe(Layer.provideMerge(RedisTestLayer));

const REPLICA_A = "local:replica-a";

const REPLICA_B = "local:replica-b";

const roomOf = (storyId: string, epoch: number) => `story/${storyId}/v/sig@${epoch}`;

layer(TestLayer, { timeout: "120 seconds" })("story presence", (it) => {
  it.effect("lists every room a replica heartbeats, once per room", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();
      const rooms = [roomOf(storyId, 1), roomOf(storyId, 2)];

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms });
      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_B, rooms: [roomOf(storyId, 1)] });

      expect(Array.sort(yield* presence.activeRooms(storyId), Order.string)).toEqual(rooms);
      expect(Array.sort(yield* presence.connectedReplicas(storyId), Order.string)).toEqual([
        REPLICA_A,
        REPLICA_B,
      ]);
    }),
  );

  it.effect("ignores a heartbeat with no rooms", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms: [] });

      expect(yield* presence.activeRooms(storyId)).toEqual([]);
      expect(yield* presence.connectedReplicas(storyId)).toEqual([]);
    }),
  );

  it.effect("prunes rooms and replicas whose heartbeat expired", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms: [roomOf(storyId, 1)] });
      yield* TestClock.adjust(Duration.seconds(20));
      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_B, rooms: [roomOf(storyId, 2)] });

      expect(yield* presence.activeRooms(storyId)).toHaveLength(2);

      yield* TestClock.adjust(Duration.seconds(11));

      const viewsKey = storyViewsPresenceKey(storyId);
      const before = yield* runRedisCommand((redis) => redis.zcard(viewsKey));
      const active = yield* presence.activeRooms(storyId);
      const after = yield* runRedisCommand((redis) => redis.zcard(viewsKey));

      expect(before).toBe(2);
      expect(active).toEqual([roomOf(storyId, 2)]);
      expect(after).toBe(1);
      expect(yield* presence.connectedReplicas(storyId)).toEqual([REPLICA_B]);
    }),
  );

  it.effect("drops the replica from the story only when its last room is released", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();
      const rooms = [roomOf(storyId, 1), roomOf(storyId, 2)];

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms });
      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_B, rooms: [roomOf(storyId, 1)] });
      yield* presence.release({ storyId, replicaKey: REPLICA_A, room: roomOf(storyId, 1) });

      expect(Array.sort(yield* presence.activeRooms(storyId), Order.string)).toEqual(rooms);
      expect(Array.sort(yield* presence.connectedReplicas(storyId), Order.string)).toEqual([
        REPLICA_A,
        REPLICA_B,
      ]);

      yield* presence.release({ storyId, replicaKey: REPLICA_A, room: roomOf(storyId, 2) });

      expect(yield* presence.activeRooms(storyId)).toEqual([roomOf(storyId, 1)]);
      expect(yield* presence.connectedReplicas(storyId)).toEqual([REPLICA_B]);
    }),
  );

  it.effect("drops the replica when its only remaining entries have expired", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms: [roomOf(storyId, 1)] });
      yield* TestClock.adjust(Duration.seconds(25));
      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms: [roomOf(storyId, 2)] });
      yield* TestClock.adjust(Duration.seconds(10));
      yield* presence.release({ storyId, replicaKey: REPLICA_A, room: roomOf(storyId, 2) });

      expect(
        yield* runRedisCommand((redis) =>
          redis.zscore(storyReplicasPresenceKey(storyId), REPLICA_A),
        ),
      ).toBeNull();
    }),
  );

  it.effect("expires the presence keys themselves", () =>
    Effect.gen(function* () {
      const presence = yield* StoryPresence;

      const storyId = createId();

      yield* presence.heartbeat({ storyId, replicaKey: REPLICA_A, rooms: [roomOf(storyId, 1)] });

      const viewsTtl = yield* runRedisCommand((redis) =>
        redis.pttl(storyViewsPresenceKey(storyId)),
      );
      const replicasTtl = yield* runRedisCommand((redis) =>
        redis.pttl(storyReplicasPresenceKey(storyId)),
      );

      expect(viewsTtl).toBeGreaterThan(0);
      expect(replicasTtl).toBeGreaterThan(0);
    }),
  );
});
