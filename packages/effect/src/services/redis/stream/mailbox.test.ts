import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Option, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "#testFixtures/redis";
import { redisStreamMailboxKey } from "./mailbox";

describe("Redis stream mailbox", () => {
  it.effect("replays retained messages independently to every attachment", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const mailbox = redis.stream.mailbox({
          id: "mailbox-replay",
          message: Schema.String,
        });

        yield* mailbox.offer("first");
        const first = yield* mailbox.attach;
        const second = yield* mailbox.attach;

        expect(yield* first.take).toBe("first");
        expect(yield* second.take).toBe("first");

        yield* mailbox.offer("second");

        expect(yield* first.take).toBe("second");
        expect(yield* second.take).toBe("second");
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("offers every message and reports the ones a terminal mailbox rejected", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const mailbox = redis.stream.mailbox({
          id: "mailbox-offer-all",
          message: Schema.String,
        });
        const reader = yield* mailbox.attach;

        expect(Chunk.toReadonlyArray(yield* mailbox.offerAll(["a", "b"]))).toStrictEqual([]);
        expect(yield* reader.take).toBe("a");
        expect(yield* reader.take).toBe("b");

        yield* mailbox.end;

        expect(Chunk.toReadonlyArray(yield* mailbox.offerAll(["c", "d"]))).toStrictEqual([
          "c",
          "d",
        ]);
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("delivers a typed failure to every attachment", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const mailbox = redis.stream.mailbox({
          id: "mailbox-fail",
          message: Schema.String,
          error: Schema.String,
        });
        const reader = yield* mailbox.attach;

        expect(yield* mailbox.fail("upstream gave up")).toBe(true);
        expect(yield* reader.take.pipe(Effect.flip)).toBe("upstream gave up");
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("makes the first terminal event global and rejects later offers", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const mailbox = redis.stream.mailbox({
          id: "mailbox-terminal",
          message: Schema.String,
        });
        const reader = yield* mailbox.attach;

        expect(yield* mailbox.end).toBe(true);
        expect(yield* mailbox.end).toBe(false);
        expect(yield* mailbox.offer("too late")).toBe(false);

        yield* reader.await;
        const [, done] = yield* reader.takeAll;
        expect(done).toBe(true);
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("fails only the local reader when retained payload decoding fails", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const id = "mailbox-invalid-payload";
        const mailbox = redis.stream.mailbox({
          id,
          message: Schema.Number,
        });

        yield* redis.stream.xadd({
          key: redisStreamMailboxKey(id),
          fields: {
            generation: "malformed-generation",
            kind: "message",
            payload: '"not-a-number"',
          },
        });

        const reader = yield* mailbox.attach;
        const error = yield* reader.take.pipe(Effect.flip);

        expect(error._tag).toBe("ParseError");
        expect(yield* mailbox.offer(1)).toBe(true);
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reports writer schema failures without appending an entry", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const id = "mailbox-invalid-offer";
        const mailbox = redis.stream.mailbox({
          id,
          message: Schema.Number,
        });

        const error = yield* mailbox.offer("not-a-number" as never).pipe(Effect.flip);

        expect(error._tag).toBe("ParseError");
        expect(yield* redis.stream.xlen(redisStreamMailboxKey(id))).toBe(0);
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("shuts down the local reader when its attachment scope closes", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const mailbox = redis.stream.mailbox({
          id: "mailbox-cancellation",
          message: Schema.String,
        });

        const reader = yield* Effect.scoped(mailbox.attach);

        expect(Option.isNone(yield* reader.size)).toBe(true);
        expect(yield* mailbox.offer("after close")).toBe(true);
        expect(Option.isNone(yield* reader.size)).toBe(true);
      }),
    ).pipe(Effect.provide(RedisTestLayer)),
  );
});
