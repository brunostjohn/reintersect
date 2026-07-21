import type { RedisPubSub, RedisSchemaPubSub, RedisStringPubSub } from "./types";
import { Effect, Schema, Stream } from "effect";

export const makeRedisSchemaPubSub = <A, I, R>(
  pubSub: RedisPubSub<string>,
  schema: Schema.Schema<A, I, R>,
): RedisSchemaPubSub<A, R> => {
  const jsonSchema = Schema.parseJson(schema);
  const encode = Schema.encode(jsonSchema);
  const decode = Schema.decode(jsonSchema);
  const publish = Effect.fn("RedisClientService.publishSchema")((message: A) =>
    encode(message).pipe(Effect.flatMap(pubSub.publish)),
  );
  const publishAll = Effect.fn("RedisClientService.publishAllSchema")(function* (
    messages: Iterable<A>,
  ) {
    const encoded = yield* Effect.forEach(messages, (message) => encode(message));

    return yield* pubSub.publishAll(encoded);
  });

  return {
    publish,
    publishAll,
    subscribe: pubSub.subscribe.pipe(Effect.map(Stream.mapEffect(decode))),
  };
};

export const makeRedisStringPubSub = (pubSub: RedisPubSub<string>): RedisStringPubSub => ({
  ...pubSub,
  forSchema: <A, I, R>(schema: Schema.Schema<A, I, R>) => makeRedisSchemaPubSub(pubSub, schema),
});
