import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { generationTraceLinks, publishGenerationTrace } from "./generationTrace";
import { RedisClientService } from "./redis";

const STREAM_ID = "stream-id";
const KEY = `reintersect::generation-trace::{${STREAM_ID}}`;

const redisLayer = (store: Map<string, string>) =>
  Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.succeed(store.get(key) ?? null),
    set: (key: string, value: object) =>
      Effect.sync(() => {
        store.set(key, JSON.stringify(value));
        return true;
      }),
  } as never);

const failingRedisLayer = Layer.succeed(RedisClientService, {
  get: () => Effect.fail({ _tag: "RedisError", message: "Redis unavailable" }),
  set: () => Effect.fail({ _tag: "RedisError", message: "Redis unavailable" }),
} as never);

describe("generation trace handoff", () => {
  it.effect("lets a later reattach link back to the generation that produced the stream", () => {
    const store = new Map<string, string>();

    return Effect.gen(function* () {
      yield* publishGenerationTrace(STREAM_ID).pipe(Effect.withSpan("jobs.runGeneration.test"));

      const stored = JSON.parse(store.get(KEY) ?? "{}");
      const [link] = yield* generationTraceLinks(STREAM_ID);

      expect(link?.span).toMatchObject({ spanId: stored.spanId, traceId: stored.traceId });
    }).pipe(Effect.provide(redisLayer(store)));
  });

  it.effect("returns no link for a stream that never published one", () =>
    Effect.gen(function* () {
      expect(yield* generationTraceLinks("unknown-stream")).toEqual([]);
    }).pipe(Effect.provide(redisLayer(new Map()))),
  );

  it.effect("ignores a forged stored value rather than linking to it", () => {
    const store = new Map([[KEY, JSON.stringify({ sampled: true, spanId: "0", traceId: "nope" })]]);

    return Effect.gen(function* () {
      expect(yield* generationTraceLinks(STREAM_ID)).toEqual([]);
    }).pipe(Effect.provide(redisLayer(store)));
  });

  it.effect("never fails a generation or a reattach when Redis rejects the handoff", () =>
    Effect.gen(function* () {
      const published = yield* Effect.exit(
        publishGenerationTrace(STREAM_ID).pipe(Effect.withSpan("jobs.runGeneration.test")),
      );

      expect(published._tag).toBe("Success");
      expect(yield* generationTraceLinks(STREAM_ID)).toEqual([]);
    }).pipe(Effect.provide(failingRedisLayer)),
  );

  it.effect("publishes nothing when there is no span to hand off", () => {
    const store = new Map<string, string>();

    return Effect.gen(function* () {
      yield* publishGenerationTrace(STREAM_ID);

      expect(Option.fromNullable(store.get(KEY))).toEqual(Option.none());
    }).pipe(Effect.withTracerEnabled(false), Effect.provide(redisLayer(store)));
  });
});
