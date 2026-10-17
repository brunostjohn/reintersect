import { describe, expect, it } from "@effect/vitest";
import { callLiveTopicsKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Option } from "effect";
import { readLiveTopics, writeLiveTopics } from "./topicsStore";

const CALL_ID = "call_topics_store";

const storeRaw = (value: string) =>
  RedisClientService.pipe(Effect.flatMap((redis) => redis.set(callLiveTopicsKey(CALL_ID), value)));

describe("topicsStore", () => {
  it.effect("keeps the first topics as revision one and reads them back", () =>
    Effect.gen(function* () {
      expect(yield* readLiveTopics(CALL_ID)).toStrictEqual([]);

      const written = yield* writeLiveTopics({
        callId: CALL_ID,
        topics: ["R&D grant sign-off", "Q4 hiring plan"],
        atMs: 60_000,
      });

      expect(written).toStrictEqual(
        Option.some({
          revision: 1,
          topics: ["R&D grant sign-off", "Q4 hiring plan"],
          atMs: 60_000,
        }),
      );
      expect(yield* readLiveTopics(CALL_ID)).toStrictEqual([
        "R&D grant sign-off",
        "Q4 hiring plan",
      ]);
      expect(yield* readLiveTopics("call_topics_other")).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("writes nothing when the same topics come back in another order or case", () =>
    Effect.gen(function* () {
      yield* writeLiveTopics({
        callId: CALL_ID,
        topics: ["R&D grant sign-off", "Q4 hiring plan"],
        atMs: 60_000,
      });

      const repeated = yield* writeLiveTopics({
        callId: CALL_ID,
        topics: ["q4 hiring plan", "r&d grant sign-off"],
        atMs: 120_000,
      });
      const quiet = yield* writeLiveTopics({ callId: CALL_ID, topics: [], atMs: 180_000 });

      expect(repeated).toStrictEqual(Option.none());
      expect(quiet).toStrictEqual(Option.none());
      expect(yield* readLiveTopics(CALL_ID)).toStrictEqual([
        "R&D grant sign-off",
        "Q4 hiring plan",
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("moves to the next revision when the topics change", () =>
    Effect.gen(function* () {
      yield* writeLiveTopics({ callId: CALL_ID, topics: ["R&D grant sign-off"], atMs: 60_000 });

      const changed = yield* writeLiveTopics({
        callId: CALL_ID,
        topics: ["R&D grant sign-off", "Vendor contract"],
        atMs: 120_000,
      });

      expect(changed).toStrictEqual(
        Option.some({
          revision: 2,
          topics: ["R&D grant sign-off", "Vendor contract"],
          atMs: 120_000,
        }),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads nothing from unreadable topics and starts over when writing", () =>
    Effect.gen(function* () {
      yield* storeRaw("not json");

      expect(yield* readLiveTopics(CALL_ID)).toStrictEqual([]);

      const written = yield* writeLiveTopics({
        callId: CALL_ID,
        topics: ["Vendor contract"],
        atMs: 60_000,
      });

      expect(Option.map(written, ({ revision }) => revision)).toStrictEqual(Option.some(1));
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
