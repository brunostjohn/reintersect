import type { RoomPreconnect } from "#calls/live/types";
import type { TimedFrame } from "#calls/live/voiceTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  callPreconnectAudioKey,
  callPreconnectMarkerKey,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Array,
  Chunk,
  Duration,
  Effect,
  Fiber,
  Layer,
  Mailbox,
  Option,
  Stream,
  TestClock,
} from "effect";
import {
  makeRoomPreconnect,
  PRECONNECT_POLL,
  preconnectFrames,
  stampArrival,
  withPreconnect,
} from "#calls/live/preconnect";

const ORIGIN_MS = Date.parse("2026-10-24T09:00:00.000Z");
const KEYS = { callId: "call_room", identity: "member:room" };
const CAPTURE = { durationMs: 6000, rttMs: 0 };

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const pcmOf = (ms: number, value = 1) => new Int16Array(ms * 16).fill(value);

const recorded = (pcm: Int16Array, rttMs = 0): RoomPreconnect => ({
  pcm,
  capture: { ...CAPTURE, rttMs },
});

const liveFrame = (wallMs: number): TimedFrame => ({
  atMs: wallMs - ORIGIN_MS,
  wallMs,
  pcm: pcmOf(10, 9),
});

const timesOf = (frames: Chunk.Chunk<TimedFrame>) =>
  Chunk.toReadonlyArray(Chunk.map(frames, ({ atMs, pcm }) => [atMs, pcm.length] as const));

const fakeRedis = () => {
  const values = new Map<string, string>();
  const bytes = new Map<string, Uint8Array>();
  const calls = { gets: 0, unlinked: Array.empty<string>() };

  const layer = Layer.succeed(RedisClientService, {
    get: (key: string) =>
      Effect.sync(() => {
        calls.gets += 1;

        return values.get(key) ?? null;
      }),
    getBytes: (key: string) => Effect.sync(() => bytes.get(key) ?? null),
    unlink: (keys: ReadonlyArray<string>) =>
      Effect.sync(() => {
        calls.unlinked = [...calls.unlinked, ...keys];
        keys.forEach((key) => {
          values.delete(key);
          bytes.delete(key);
        });

        return keys.length;
      }),
  } as unknown as RedisClientService);

  const mark = (startedAt: number, capture: typeof CAPTURE | null = null) =>
    values.set(callPreconnectMarkerKey(KEYS), JSON.stringify({ startedAt, capture }));

  const upload = (startedAt: number, pcm: Int16Array) => {
    bytes.set(callPreconnectAudioKey(KEYS), new Uint8Array(pcm.buffer.slice(0)));
    mark(startedAt, CAPTURE);
  };

  return { calls, layer, mark, upload };
};

describe("preconnectFrames", () => {
  it("lays the room's recording out so it ends where the live audio starts", () => {
    const frames = preconnectFrames({
      preconnect: recorded(pcmOf(250)),
      endWallMs: ORIGIN_MS + 6000,
      timelineOriginMs: ORIGIN_MS,
    });

    expect(Array.map(frames, ({ atMs, pcm }) => [atMs, pcm.length])).toEqual([
      [5750, 1600],
      [5850, 1600],
      [5950, 800],
    ]);
  });

  it("drops the tail the live audio also carries, half a round trip long", () => {
    const frames = preconnectFrames({
      preconnect: recorded(pcmOf(250), 100),
      endWallMs: ORIGIN_MS + 6000,
      timelineOriginMs: ORIGIN_MS,
    });

    expect(Array.map(frames, ({ atMs, pcm }) => [atMs, pcm.length])).toEqual([
      [5800, 1600],
      [5900, 1600],
    ]);
  });

  it("returns nothing for an empty recording or one shorter than the overlap", () => {
    expect(
      preconnectFrames({
        preconnect: recorded(new Int16Array(0)),
        endWallMs: ORIGIN_MS,
        timelineOriginMs: ORIGIN_MS,
      }),
    ).toEqual([]);
    expect(
      preconnectFrames({
        preconnect: recorded(pcmOf(40), 100),
        endWallMs: ORIGIN_MS,
        timelineOriginMs: ORIGIN_MS,
      }),
    ).toEqual([]);
  });
});

describe("stampArrival", () => {
  it.effect("stamps frames that arrived together once and keeps them in one chunk", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 2000);

      const chunks = yield* stampArrival({
        audio: Stream.fromIterable([pcmOf(10), pcmOf(10), pcmOf(10)]),
        timelineOriginMs: ORIGIN_MS,
      }).pipe(Stream.chunks, Stream.runCollect);

      expect(Chunk.toReadonlyArray(Chunk.map(chunks, timesOf))).toEqual([
        [
          [2000, 160],
          [2000, 160],
          [2000, 160],
        ],
      ]);
    }),
  );

  it.effect("lays the frames held since the subscription back to back up to the read", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 2000);

      const frames = yield* stampArrival({
        audio: Stream.fromIterable(Array.makeBy(6, () => pcmOf(100))).pipe(Stream.rechunk(1)),
        timelineOriginMs: ORIGIN_MS,
        heldSinceMs: ORIGIN_MS + 1500,
      }).pipe(Stream.runCollect);

      expect(timesOf(frames)).toEqual([
        [1500, 1600],
        [1600, 1600],
        [1700, 1600],
        [1800, 1600],
        [1900, 1600],
        [2000, 1600],
      ]);
    }),
  );

  it.effect("goes back to arrival stamps once the held frames reach the read", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 2000);

      const frames = yield* stampArrival({
        audio: Stream.make(pcmOf(100), pcmOf(100)),
        timelineOriginMs: ORIGIN_MS,
        heldSinceMs: ORIGIN_MS + 1950,
      }).pipe(Stream.runCollect);

      expect(timesOf(frames)).toEqual([
        [1950, 1600],
        [2000, 1600],
      ]);
    }),
  );
});

describe("withPreconnect", () => {
  it.effect("plays the recording first, then the live frames in order", () =>
    Effect.gen(function* () {
      const frames = yield* withPreconnect({
        live: Stream.make(liveFrame(ORIGIN_MS + 6000), liveFrame(ORIGIN_MS + 6010)),
        preconnect: () => Effect.succeedSome(recorded(pcmOf(200, 3))),
        timelineOriginMs: ORIGIN_MS,
      }).pipe(Stream.runCollect);

      expect(timesOf(frames)).toEqual([
        [5800, 1600],
        [5900, 1600],
        [6000, 160],
        [6010, 160],
      ]);
    }),
  );

  it.effect("passes the live frames through untouched when nothing was recorded", () =>
    Effect.gen(function* () {
      const frames = yield* withPreconnect({
        live: Stream.make(liveFrame(ORIGIN_MS + 1000), liveFrame(ORIGIN_MS + 1010)),
        preconnect: () => Effect.succeedNone,
        timelineOriginMs: ORIGIN_MS,
      }).pipe(Stream.runCollect);

      expect(timesOf(frames)).toEqual([
        [1000, 160],
        [1010, 160],
      ]);
    }),
  );

  it.effect("stamps each live frame as it arrives while it waits for the recording", () =>
    Effect.gen(function* () {
      const source = yield* Mailbox.make<Int16Array>();

      yield* TestClock.setTime(ORIGIN_MS + 6000);
      yield* source.offer(pcmOf(10));

      const collected = yield* withPreconnect({
        live: stampArrival({ audio: Mailbox.toStream(source), timelineOriginMs: ORIGIN_MS }),
        preconnect: () =>
          Effect.sleep(Duration.seconds(2)).pipe(Effect.as(Option.some(recorded(pcmOf(100))))),
        timelineOriginMs: ORIGIN_MS,
      }).pipe(Stream.runCollect, Effect.fork);

      yield* settle;
      yield* TestClock.adjust(Duration.millis(500));
      yield* source.offer(pcmOf(10));
      yield* settle;
      yield* TestClock.adjust(Duration.millis(500));
      yield* source.offer(pcmOf(10));
      yield* settle;
      yield* TestClock.adjust(Duration.seconds(1));
      yield* source.end;

      expect(timesOf(yield* Fiber.join(collected))).toEqual([
        [5900, 1600],
        [6000, 160],
        [6500, 160],
        [7000, 160],
      ]);
    }),
  );

  it.effect("lets every frame through after the wait, more than the wait buffer holds", () =>
    Effect.gen(function* () {
      const source = yield* Mailbox.make<TimedFrame>();
      const later = Array.makeBy(6000, (index) => liveFrame(ORIGIN_MS + 1010 + index * 10));

      yield* source.offer(liveFrame(ORIGIN_MS + 1000));

      const collected = yield* withPreconnect({
        live: Mailbox.toStream(source),
        preconnect: () => Effect.succeedNone,
        timelineOriginMs: ORIGIN_MS,
      }).pipe(Stream.runCollect, Effect.fork);

      yield* settle;
      yield* source.offerAll(later);
      yield* source.end;

      const frames = yield* Fiber.join(collected);

      expect(Chunk.size(frames)).toBe(6001);
      expect(Chunk.last(frames).pipe(Option.map(({ atMs }) => atMs))).toEqual(
        Option.some(1000 + 6000 * 10),
      );
    }),
  );
});

describe("makeRoomPreconnect", () => {
  it.effect("starts at once when the room device never marked a recording", () => {
    const redis = fakeRedis();

    return Effect.gen(function* () {
      const { take } = yield* makeRoomPreconnect(KEYS);

      expect(yield* take(ORIGIN_MS)).toEqual(Option.none());
      expect(redis.calls).toEqual({ gets: 1, unlinked: [] });
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("waits for the recording the marker promises and hands it over once", () => {
    const redis = fakeRedis();
    const pcm = pcmOf(300, 4);

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 10_000);
      redis.mark(ORIGIN_MS + 8000);

      const { take } = yield* makeRoomPreconnect(KEYS);
      const taking = yield* Effect.fork(take(ORIGIN_MS + 10_000));

      yield* settle;
      yield* TestClock.adjust(Duration.seconds(1));

      expect(Option.isNone(yield* Fiber.poll(taking))).toBe(true);

      redis.upload(ORIGIN_MS + 8000, pcm);
      yield* TestClock.adjust(PRECONNECT_POLL);

      const taken = yield* Fiber.join(taking);

      expect(Option.map(taken, ({ pcm: audio }) => Array.fromIterable(audio))).toEqual(
        Option.some(Array.fromIterable(pcm)),
      );
      expect(Option.map(taken, ({ capture }) => capture)).toEqual(Option.some(CAPTURE));
      expect(redis.calls.unlinked).toEqual([
        callPreconnectMarkerKey(KEYS),
        callPreconnectAudioKey(KEYS),
      ]);
      expect(yield* take(ORIGIN_MS + 10_000)).toEqual(Option.none());
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("gives up 20 seconds after the marker and leaves the track to live audio", () => {
    const redis = fakeRedis();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 15_000);
      redis.mark(ORIGIN_MS);

      const { take } = yield* makeRoomPreconnect(KEYS);
      const taking = yield* Effect.fork(take(ORIGIN_MS + 15_000));

      yield* settle;
      yield* TestClock.adjust(Duration.millis(4500));

      expect(Option.isNone(yield* Fiber.poll(taking))).toBe(true);

      yield* TestClock.adjust(Duration.millis(500));

      expect(yield* Fiber.join(taking)).toEqual(Option.none());
      expect(redis.calls.unlinked).toEqual([
        callPreconnectMarkerKey(KEYS),
        callPreconnectAudioKey(KEYS),
      ]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("ignores a recording whose wait ran out before the track started", () => {
    const redis = fakeRedis();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 25_000);
      redis.upload(ORIGIN_MS, pcmOf(100));

      const { take } = yield* makeRoomPreconnect(KEYS);

      expect(yield* take(ORIGIN_MS + 25_000)).toEqual(Option.none());
      expect(redis.calls.unlinked).toHaveLength(2);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("takes a recording that already landed after the live wait ran out", () => {
    const redis = fakeRedis();
    const pcm = pcmOf(100, 5);

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 8000);
      redis.upload(ORIGIN_MS, pcm);

      const { take } = yield* makeRoomPreconnect(KEYS);
      const taken = yield* take(ORIGIN_MS + 1000);

      expect(Option.map(taken, ({ pcm: audio }) => Array.fromIterable(audio))).toEqual(
        Option.some(Array.fromIterable(pcm)),
      );
      expect(redis.calls.unlinked).toHaveLength(2);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("gives up 5 seconds after the first live frame when no recording follows", () => {
    const redis = fakeRedis();

    return Effect.gen(function* () {
      yield* TestClock.setTime(ORIGIN_MS + 3000);
      redis.mark(ORIGIN_MS);

      const { take } = yield* makeRoomPreconnect(KEYS);
      const taking = yield* Effect.fork(take(ORIGIN_MS + 1000));

      yield* settle;
      yield* TestClock.adjust(Duration.millis(2500));

      expect(Option.isNone(yield* Fiber.poll(taking))).toBe(true);

      yield* TestClock.adjust(Duration.millis(500));

      expect(yield* Fiber.join(taking)).toEqual(Option.none());
      expect(redis.calls.unlinked).toEqual([
        callPreconnectMarkerKey(KEYS),
        callPreconnectAudioKey(KEYS),
      ]);
    }).pipe(Effect.provide(redis.layer));
  });
});
