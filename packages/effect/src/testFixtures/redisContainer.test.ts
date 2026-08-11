import { randomUUID } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Stream } from "effect";
import { RedisClientService } from "#services/redis";
import {
  observeRedisPublications,
  RedisContainerTestLayer,
  runRedisCommand,
} from "#testFixtures/redis";

describe("RedisContainerTestLayer", () => {
  it.effect("delivers publications through an isolated subscription", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        const channel = `redis-test:${randomUUID()}`;
        const pubSub = yield* redis.subscribe(channel);
        const stream = yield* pubSub.subscribe;
        const delivered = yield* pubSub.publish("payload");
        const received = yield* Stream.runHead(stream);

        expect(delivered).toBe(1);
        expect(Option.getOrThrow(received)).toBe("payload");
      }),
    ).pipe(Effect.provide(RedisContainerTestLayer)),
  );

  it.effect("preserves empty channels and messages in observed publications", () =>
    Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* runRedisCommand((redis) => redis.publish("channel", ""));
          yield* runRedisCommand((redis) => redis.publish("", "message"));
        }),
      });

      expect(publications).toStrictEqual([
        { channel: "channel", message: "" },
        { channel: "", message: "message" },
      ]);
    }).pipe(Effect.provide(RedisContainerTestLayer)),
  );
});
