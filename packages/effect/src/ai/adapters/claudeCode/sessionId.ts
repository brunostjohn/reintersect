import { randomUUID } from "node:crypto";
import { KeyValueStore } from "@effect/platform";
import { Duration, Effect, Option, Schema } from "effect";
import { randomTTL } from "#ai/adapters/claudeCode/utils";
import { RedisClientService } from "#services/index";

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
  const kv = yield* KeyValueStore.KeyValueStore;
  const fs = kv.forSchema(RedisSessionSchema);
  const redis = yield* RedisClientService;

  const session = yield* fs.get(`{claude-code}:session-id:${apiKeyHash}`);

  if (Option.isSome(session)) {
    yield* fs.set(`{claude-code}:session-id:${apiKeyHash}`, {
      id: session.value.id,
      lastUsed: Date.now(),
      ttl: session.value.ttl,
    });
    yield* redis.expire(
      `{claude-code}:session-id:${apiKeyHash}`,
      Duration.seconds(session.value.ttl),
    );

    return session.value.id;
  }

  const id = randomUUID();

  const ttl = Duration.seconds(Math.round(randomTTL()));

  yield* fs.set(`{claude-code}:session-id:${apiKeyHash}`, {
    id,
    lastUsed: Date.now(),
    ttl: ttl.pipe(Duration.toSeconds),
  });

  yield* redis.expire(`{claude-code}:session-id:${apiKeyHash}`, ttl);

  return id;
});
