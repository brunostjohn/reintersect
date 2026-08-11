import { randomUUID } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Fiber, Option, pipe, Stream } from "effect";
import { RedisClientService } from "#services/redis";
import { observeRedisPublications, RedisTestLayer, runRedisCommand } from "#testFixtures/redis";

describe("RedisTestLayer", () => {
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
    ).pipe(Effect.provide(RedisTestLayer)),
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
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("observes exact publications while Redis clients disconnect concurrently", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const channels = pipe(
        Array.range(1, 30),
        Array.map((index) => `redis-monitor-race:${index}:${randomUUID()}`),
      );
      const disconnectClient = Effect.acquireUseRelease(
        Effect.sync(() => redis.getConnection.duplicate()),
        (connection) => Effect.tryPromise(() => connection.quit()),
        (connection) => Effect.sync(() => connection.disconnect()),
      );

      const { publications: allPublications, result: individualObservations } =
        yield* observeRedisPublications({
          operation: Effect.gen(function* () {
            const disconnectingClients = yield* Effect.forEach(
              Array.range(1, 200),
              () => disconnectClient,
              { concurrency: 8 },
            ).pipe(Effect.fork);

            const observations = yield* Effect.forEach(channels, (channel) =>
              observeRedisPublications({
                operation: runRedisCommand((connection) => connection.publish(channel, "payload")),
              }).pipe(
                Effect.map(({ publications: observedPublications }) => ({
                  channel,
                  publications: observedPublications,
                })),
              ),
            );

            yield* Fiber.join(disconnectingClients);
            return observations;
          }),
        });

      pipe(
        individualObservations,
        Array.forEach(({ channel, publications: observedPublications }) => {
          expect(observedPublications).toStrictEqual([{ channel, message: "payload" }]);
        }),
      );
      expect(allPublications).toStrictEqual(
        pipe(
          channels,
          Array.map((channel) => ({ channel, message: "payload" })),
        ),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
