import type { RedisPubSub, RedisSchemaPubSub } from "@/services/redis";
import { describe, expect, it } from "@effect/vitest";
import { Array, Context, Effect, Option, Ref, Schema, Stream } from "effect";
import { expectTypeOf } from "vitest";
import { makeRedisSchemaPubSub } from "./schemaPubSub";

const DatedEventSchema = Schema.Struct({
  id: Schema.String,
  occurredAt: Schema.Date,
});

const PositiveCountSchema = Schema.Struct({
  count: Schema.Number.pipe(Schema.positive()),
});

class RedisSchemaPrefix extends Context.Tag("@reintersect/effect/test/RedisSchemaPrefix")<
  RedisSchemaPrefix,
  string
>() {}

const ContextualStringSchema = Schema.transformOrFail(Schema.String, Schema.String, {
  decode: (value) => RedisSchemaPrefix.pipe(Effect.map((prefix) => `${prefix}${value}`)),
  encode: (value) => RedisSchemaPrefix.pipe(Effect.map((prefix) => value.slice(prefix.length))),
});

const makeTestPubSub = Effect.fn("redis.schemaPubSub.test.make")(function* (
  inbound: Iterable<string> = [],
) {
  const published = yield* Ref.make<ReadonlyArray<string>>([]);
  const publish = Effect.fn("redis.schemaPubSub.test.publish")((message: string) =>
    Ref.update(published, Array.append(message)).pipe(Effect.as(1)),
  );
  const pubSub = {
    publish,
    publishAll: Effect.fn("redis.schemaPubSub.test.publishAll")((messages: Iterable<string>) =>
      Effect.forEach(messages, publish, { discard: true }).pipe(Effect.as(true)),
    ),
    subscribe: Effect.succeed(Stream.fromIterable(inbound)),
  } satisfies RedisPubSub<string>;

  return { pubSub, published };
});

describe("makeRedisSchemaPubSub", () => {
  it.effect("encodes transformed values as schema JSON", () =>
    Effect.gen(function* () {
      const { pubSub, published } = yield* makeTestPubSub();
      const events = makeRedisSchemaPubSub(pubSub, DatedEventSchema);

      expectTypeOf(events).toEqualTypeOf<
        RedisSchemaPubSub<Schema.Schema.Type<typeof DatedEventSchema>, never>
      >();

      yield* events.publish({
        id: "event-id",
        occurredAt: new Date("2026-07-18T12:00:00.000Z"),
      });

      expect(yield* Ref.get(published)).toStrictEqual([
        '{"id":"event-id","occurredAt":"2026-07-18T12:00:00.000Z"}',
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("does not publish a value that fails schema encoding", () =>
    Effect.gen(function* () {
      const { pubSub, published } = yield* makeTestPubSub();
      const events = makeRedisSchemaPubSub(pubSub, PositiveCountSchema);

      const error = yield* events.publish({ count: 0 }).pipe(Effect.flip);

      expect(error._tag).toBe("ParseError");
      expect(yield* Ref.get(published)).toStrictEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("validates every value before publishAll sends any messages", () =>
    Effect.gen(function* () {
      const { pubSub, published } = yield* makeTestPubSub();
      const events = makeRedisSchemaPubSub(pubSub, PositiveCountSchema);

      const error = yield* events.publishAll([{ count: 1 }, { count: 0 }]).pipe(Effect.flip);

      expect(error._tag).toBe("ParseError");
      expect(yield* Ref.get(published)).toStrictEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("fails the stream when a message is not JSON", () =>
    Effect.gen(function* () {
      const { pubSub } = yield* makeTestPubSub(["not-json"]);
      const events = makeRedisSchemaPubSub(pubSub, PositiveCountSchema);
      const stream = yield* events.subscribe;

      const error = yield* Stream.runDrain(stream).pipe(Effect.flip);

      expect(error._tag).toBe("ParseError");
    }).pipe(Effect.scoped),
  );

  it.effect("fails the stream when JSON does not satisfy the schema", () =>
    Effect.gen(function* () {
      const { pubSub } = yield* makeTestPubSub(['{"count":0}']);
      const events = makeRedisSchemaPubSub(pubSub, PositiveCountSchema);
      const stream = yield* events.subscribe;

      const error = yield* Stream.runDrain(stream).pipe(Effect.flip);

      expect(error._tag).toBe("ParseError");
    }).pipe(Effect.scoped),
  );

  it.effect("carries schema context through publishing and subscription", () =>
    Effect.gen(function* () {
      const { pubSub, published } = yield* makeTestPubSub(['"event"']);
      const events = makeRedisSchemaPubSub(pubSub, ContextualStringSchema);

      expectTypeOf(events).toEqualTypeOf<RedisSchemaPubSub<string, RedisSchemaPrefix>>();

      yield* events
        .publish("prefix:event")
        .pipe(Effect.provideService(RedisSchemaPrefix, "prefix:"));
      const stream = yield* events.subscribe;
      const decoded = yield* Stream.runHead(stream).pipe(
        Effect.provideService(RedisSchemaPrefix, "prefix:"),
      );

      expect(yield* Ref.get(published)).toStrictEqual(['"event"']);
      expect(Option.getOrThrow(decoded)).toBe("prefix:event");
    }).pipe(Effect.scoped),
  );
});
