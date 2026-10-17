import { describe, expect, it } from "@effect/vitest";
import { RedisError, RedisGetCause, RedisSetCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Exit, Layer, Option } from "effect";
import { findIdempotentResponse, rememberIdempotentResponse } from "./idempotency.ts";

const OPTIONS = {
  streamId: "stream_1",
  idempotencyKey: Option.some("export-2026-09-24"),
  body: '{"ok":true}',
};

const redisLayer = (setIfAbsent: () => Effect.Effect<boolean, RedisError>) =>
  Layer.succeed(RedisClientService, { setIfAbsent } as unknown as RedisClientService);

const redisGetLayer = (get: () => Effect.Effect<string | null, RedisError>) =>
  Layer.succeed(RedisClientService, { get } as unknown as RedisClientService);

describe("findIdempotentResponse", () => {
  it.effect("returns the cached response", () =>
    Effect.gen(function* () {
      const cached = yield* findIdempotentResponse(OPTIONS.streamId, OPTIONS.idempotencyKey).pipe(
        Effect.provide(redisGetLayer(() => Effect.succeed(OPTIONS.body))),
      );

      expect(cached).toStrictEqual(Option.some(OPTIONS.body));
    }),
  );

  it.effect("treats a Redis read failure as no cached response", () =>
    Effect.gen(function* () {
      const cached = yield* findIdempotentResponse(OPTIONS.streamId, OPTIONS.idempotencyKey).pipe(
        Effect.provide(
          redisGetLayer(() =>
            Effect.fail(
              new RedisError({
                cause: new RedisGetCause({ message: "unavailable", originalError: Option.none() }),
              }),
            ),
          ),
        ),
      );

      expect(cached).toStrictEqual(Option.none());
    }),
  );

  it.effect("lets a Redis read defect propagate", () =>
    Effect.gen(function* () {
      const exit = yield* findIdempotentResponse(OPTIONS.streamId, OPTIONS.idempotencyKey).pipe(
        Effect.provide(redisGetLayer(() => Effect.die("client crashed"))),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.die("client crashed"));
    }),
  );
});

describe("rememberIdempotentResponse", () => {
  it.effect("ignores a Redis write failure", () =>
    Effect.gen(function* () {
      const exit = yield* rememberIdempotentResponse(OPTIONS).pipe(
        Effect.provide(
          redisLayer(() =>
            Effect.fail(
              new RedisError({
                cause: new RedisSetCause({ message: "unavailable", originalError: Option.none() }),
              }),
            ),
          ),
        ),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.void);
    }),
  );

  it.effect("lets a Redis defect propagate", () =>
    Effect.gen(function* () {
      const exit = yield* rememberIdempotentResponse(OPTIONS).pipe(
        Effect.provide(redisLayer(() => Effect.die("client crashed"))),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.die("client crashed"));
    }),
  );
});
