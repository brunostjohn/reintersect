import { randomUUID } from "node:crypto";
import { KeyValueStore } from "@effect/platform";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { randomTTL } from "#ai/adapters/claudeCode/utils";
import { RedisClientService } from "#services/index";
import { makeRedisKeyValueStoreKey } from "#services/redisKeyValueStore";

const RedisSessionSchema = Schema.Struct({
  id: Schema.String,
  lastUsed: Schema.Number,
  ttl: Schema.Number,
});

export const getSessionId = Effect.fn("claudeCode.getSessionId")(function* (credentialsId: string) {
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  const key = `{claude-code}:session-id:${credentialsId}`;
  const sessions = kv.forSchema(RedisSessionSchema);
  const stored = yield* sessions.get(key);

  if (Option.isSome(stored)) {
    const now = yield* Clock.currentTimeMillis;

    yield* redis.set(
      makeRedisKeyValueStoreKey(key),
      { id: stored.value.id, lastUsed: now, ttl: stored.value.ttl },
      { expire: Duration.seconds(stored.value.ttl) },
    );

    return stored.value.id;
  }

  const ttl = yield* randomTTL;
  const now = yield* Clock.currentTimeMillis;
  const candidate = {
    id: yield* Effect.sync(randomUUID),
    lastUsed: now,
    ttl: Duration.toSeconds(ttl),
  };

  const claimed = yield* redis.setIfAbsent(makeRedisKeyValueStoreKey(key), candidate, ttl);

  if (claimed) return candidate.id;

  const winner = yield* sessions.get(key);

  return yield* Option.match(winner, {
    onNone: () =>
      Effect.die(
        new Error("Claude Code session was absent immediately after another writer claimed it"),
      ),
    onSome: (session) => Effect.succeed(session.id),
  });
});
