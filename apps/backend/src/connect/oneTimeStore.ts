import type { Duration } from "effect";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { mintConnectToken } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";

export interface OneTimeStore<A, I extends object> {
  readonly name: string;
  readonly schema: Schema.Schema<A, I>;
  readonly ttl: Duration.Duration;
}

const storeKey = (name: string, id: string) => `reintersect::connect::${name}::{${id}}`;

export interface PutOneTimeOptions<A, I extends object> {
  readonly store: OneTimeStore<A, I>;
  readonly value: A;
}

export const putOneTime = Effect.fn("connect.oneTimeStore.put")(function* <A, I extends object>({
  store,
  value,
}: PutOneTimeOptions<A, I>) {
  const redis = yield* RedisClientService;

  const id = mintConnectToken();
  const encoded = yield* Effect.orDie(Schema.encode(store.schema)(value));

  yield* redis.set(storeKey(store.name, id), encoded, { expire: store.ttl });

  return id;
});

export interface OneTimeEntry<A, I extends object> {
  readonly store: OneTimeStore<A, I>;
  readonly id: string;
}

export const takeOneTime = Effect.fn("connect.oneTimeStore.take")(function* <A, I extends object>({
  store,
  id,
}: OneTimeEntry<A, I>) {
  const redis = yield* RedisClientService;

  const key = storeKey(store.name, id);
  const raw = yield* redis.get(key);

  if (raw === null) return Option.none<A>();

  const deleted = yield* redis.delete(key);

  if (deleted === 0) return Option.none<A>();

  return Schema.decodeUnknownOption(Schema.parseJson(store.schema))(raw);
});

export const readOneTime = Effect.fn("connect.oneTimeStore.read")(function* <A, I extends object>({
  store,
  id,
}: OneTimeEntry<A, I>) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(storeKey(store.name, id));

  return Option.flatMap(
    Option.fromNullable(raw),
    Schema.decodeUnknownOption(Schema.parseJson(store.schema)),
  );
});

export const dropOneTime = Effect.fn("connect.oneTimeStore.drop")(function* <A, I extends object>({
  store,
  id,
}: OneTimeEntry<A, I>) {
  const redis = yield* RedisClientService;

  yield* redis.delete(storeKey(store.name, id));
});
