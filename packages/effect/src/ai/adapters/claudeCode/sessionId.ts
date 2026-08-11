import { randomUUID } from "node:crypto";
import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Option, Schema } from "effect";
import { randomTTL } from "#ai/adapters/claudeCode/utils";
import { RedisClientService } from "#services/index";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore";

const RedisSessionSchema = Schema.Struct({
  id: Schema.String,
  lastUsed: Schema.Number,
  ttl: Schema.Number,
});

export const getSessionId = Effect.fn("claudeCode.getSessionId")(function* (apiKeyHash: string) {
  const key = `{claude-code}:session-id:${apiKeyHash}`;
  const kv = yield* KeyValueStore.KeyValueStore;
  const fs = kv.forSchema(RedisSessionSchema);
  const redis = yield* RedisClientService;

  const session = yield* fs.get(key);

  if (Option.isSome(session)) {
    const ttl = Duration.seconds(session.value.ttl);
    yield* redis.set(
      makeRedisKeyValueStoreKey(key),
      { id: session.value.id, lastUsed: Date.now(), ttl: session.value.ttl },
      { expire: ttl },
    );

    return session.value.id;
  }

  const id = randomUUID();

  const ttl = randomTTL();

  yield* redis.set(
    makeRedisKeyValueStoreKey(key),
    { id, lastUsed: Date.now(), ttl: ttl.pipe(Duration.toSeconds) },
    { expire: ttl },
  );

  return id;
});
