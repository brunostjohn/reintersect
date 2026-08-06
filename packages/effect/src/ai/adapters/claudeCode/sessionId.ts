import { randomUUID } from "node:crypto";
import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Option, Schema } from "effect";
import { randomTTL } from "#ai/adapters/claudeCode/utils";
import { RedisClientService } from "#services/index";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore";

// export function getSessionID(apiKeyHash: string): string {
//     const now = Date.now();
//     const entry = sessionMap.get(apiKeyHash);
//     if (entry && now - entry.lastUsed < entry.ttl) {
//       entry.lastUsed = now;
//       return entry.id;
//     }
//     // Clean up expired sessions
//     for (const [key, val] of sessionMap) {
//       if (now - val.lastUsed >= val.ttl) sessionMap.delete(key);
//     }
//     const id = crypto.randomUUID();
//     sessionMap.set(apiKeyHash, { id, lastUsed: now, ttl: randomTTL() });
//     return id;
//   }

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

  const ttl = Duration.seconds(Math.round(randomTTL()));

  yield* redis.set(
    makeRedisKeyValueStoreKey(key),
    { id, lastUsed: Date.now(), ttl: ttl.pipe(Duration.toSeconds) },
    { expire: ttl },
  );

  return id;
});
