import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Option, TestClock } from "effect";
import * as Y from "yjs";
import { STORY_COLLAB_WAL_PAGE_SIZE, STORY_COLLAB_WAL_TTL } from "#collab/config";
import { appendWal, readWal, snapshotCovers, storyWalKey, trimCoveredWal, trimWal } from "./wal";

const roomOf = () => `story/${createId()}/v/sig@1`;

const updateOf = (index: number) => Uint8Array.from([index % 256, 1, 2, 3]);

const WAL_TTL_MILLIS = Duration.toMillis(STORY_COLLAB_WAL_TTL);

const typed = (doc: Y.Doc, body: string) => {
  const before = Y.encodeStateVector(doc);

  doc.getText("story").insert(0, body);

  return Y.encodeStateAsUpdate(doc, before);
};

const appendAll = (room: string, count: number) =>
  Effect.forEach(Array.range(1, count), (index) => appendWal({ room, update: updateOf(index) }));

layer(RedisTestLayer, { timeout: "120 seconds" })("story write-ahead log", (it) => {
  it.effect("reads entries back in append order with their bytes and append time", () =>
    Effect.gen(function* () {
      const room = roomOf();

      const first = yield* appendWal({ room, update: updateOf(1) });

      yield* TestClock.adjust(Duration.seconds(5));

      const second = yield* appendWal({ room, update: updateOf(2) });
      const entries = yield* readWal({ room });

      expect(entries).toEqual([
        { id: first, update: updateOf(1), at: 0 },
        { id: second, update: updateOf(2), at: 5000 },
      ]);
    }),
  );

  it.effect("reads only the entries after a given id", () =>
    Effect.gen(function* () {
      const room = roomOf();

      const ids = yield* appendAll(room, 4);
      const entries = yield* readWal({ room, after: ids[1] });

      expect(Array.map(entries, ({ id }) => id)).toEqual(ids.slice(2));
    }),
  );

  it.effect("pages through a log longer than one read", () =>
    Effect.gen(function* () {
      const room = roomOf();

      const ids = yield* appendAll(room, STORY_COLLAB_WAL_PAGE_SIZE * 2 + 1);
      const entries = yield* readWal({ room });
      const exactPages = yield* readWal({ room, after: ids[0] });

      expect(Array.map(entries, ({ id }) => id)).toEqual(ids);
      expect(exactPages).toHaveLength(STORY_COLLAB_WAL_PAGE_SIZE * 2);
    }),
  );

  it.effect("reads an empty or missing log as no entries", () =>
    Effect.gen(function* () {
      expect(yield* readWal({ room: roomOf() })).toEqual([]);
    }),
  );

  it.effect("trims every entry older than the given id and keeps that id", () =>
    Effect.gen(function* () {
      const room = roomOf();

      const ids = yield* appendAll(room, 5);
      const trimmed = yield* trimWal({ room, minId: ids[2] });
      const entries = yield* readWal({ room });

      expect(trimmed).toBe(2);
      expect(Array.map(entries, ({ id }) => id)).toEqual(ids.slice(2));
      expect(yield* trimWal({ room, minId: ids[2] })).toBe(0);
    }),
  );

  it.effect("keeps a log alive for a day after its latest append", () =>
    Effect.gen(function* () {
      const room = roomOf();
      const key = storyWalKey(room);

      yield* appendWal({ room, update: updateOf(1) });

      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      yield* runRedisCommand((redis) => redis.pexpire(key, 1000));
      yield* appendWal({ room, update: updateOf(2) });

      const refreshed = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(ttl).toBeGreaterThan(WAL_TTL_MILLIS - 60_000);
      expect(ttl).toBeLessThanOrEqual(WAL_TTL_MILLIS);
      expect(refreshed).toBeGreaterThan(WAL_TTL_MILLIS - 60_000);
    }),
  );

  it.effect("keeps each room in its own stream", () =>
    Effect.gen(function* () {
      const roomA = roomOf();
      const roomB = roomOf();

      yield* appendAll(roomA, 2);
      yield* appendAll(roomB, 3);

      expect(yield* readWal({ room: roomA })).toHaveLength(2);
      expect(yield* readWal({ room: roomB })).toHaveLength(3);
      expect(yield* runRedisCommand((redis) => redis.xlen(storyWalKey(roomB)))).toBe(3);
    }),
  );

  it.effect("trims only the entries the owner's state provably holds", () =>
    Effect.gen(function* () {
      const room = roomOf();
      const owner = new Y.Doc();
      const alice = new Y.Doc();
      const bob = new Y.Doc();
      const first = typed(alice, "Ship");
      const unrelayed = typed(bob, "Hold");
      const later = typed(alice, "Friday ");

      Y.applyUpdate(owner, first);
      Y.applyUpdate(owner, later);

      const [firstId, unrelayedId, laterId] = yield* Effect.forEach(
        [first, unrelayed, later],
        (update) => appendWal({ room, update }),
      );
      const covered = yield* trimCoveredWal({
        room,
        after: Option.none(),
        covers: snapshotCovers(Y.snapshot(owner)),
      });

      expect(covered).toEqual(Option.some(firstId));
      expect(Array.map(yield* readWal({ room }), ({ id }) => id)).toEqual([unrelayedId, laterId]);

      Y.applyUpdate(owner, unrelayed);

      const caughtUp = yield* trimCoveredWal({
        room,
        after: covered,
        covers: snapshotCovers(Y.snapshot(owner)),
      });

      expect(caughtUp).toEqual(Option.some(laterId));
      expect(yield* readWal({ room })).toEqual([]);
    }),
  );

  it.effect("trims nothing while the oldest entry hasn't reached the owner", () =>
    Effect.gen(function* () {
      const room = roomOf();
      const owner = new Y.Doc();
      const alice = new Y.Doc();
      const pending = typed(alice, "Ship");
      const ids = yield* Effect.forEach([pending, typed(alice, "Friday ")], (update) =>
        appendWal({ room, update }),
      );

      expect(
        yield* trimCoveredWal({
          room,
          after: Option.none(),
          covers: snapshotCovers(Y.snapshot(owner)),
        }),
      ).toEqual(Option.none());
      expect(Array.map(yield* readWal({ room }), ({ id }) => id)).toEqual(ids);
    }),
  );

  it.effect("reads only the entries after the last one it trimmed", () =>
    Effect.gen(function* () {
      const room = roomOf();
      const inspected: Array<Uint8Array> = [];

      const ids = yield* appendAll(room, 5);
      const covered = yield* trimCoveredWal({
        room,
        after: Option.some(ids[2]),
        covers: (update) => {
          inspected.push(update);

          return true;
        },
      });

      expect(covered).toEqual(Option.some(ids[4]));
      expect(inspected).toEqual([updateOf(4), updateOf(5)]);
      expect(yield* readWal({ room })).toEqual([]);
    }),
  );
});
