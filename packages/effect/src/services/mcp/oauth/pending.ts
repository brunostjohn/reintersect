import type { PendingConnect } from "./schemas";
import { Effect, Option, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { MCP_OAUTH_PENDING_TTL, MCP_OAUTH_STATE_BYTES, MCP_OAUTH_STATE_PATTERN } from "./constants";
import { McpOAuthStorageError } from "./errors";
import { PendingConnectJson } from "./schemas";

const pendingKey = (state: string) => `reintersect::mcp-oauth::pending::{${state}}`;

const redisUnavailable = () => new McpOAuthStorageError({ store: "Redis" });

export const generateOAuthState = Effect.sync(() =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(MCP_OAUTH_STATE_BYTES))).toString("base64url"),
);

export const putPendingConnect = Effect.fn("mcpOAuth.pending.put")(function* (
  state: string,
  pending: PendingConnect,
) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(PendingConnectJson)(pending).pipe(Effect.orDie);

  yield* redis
    .set(pendingKey(state), encoded, { expire: MCP_OAUTH_PENDING_TTL })
    .pipe(Effect.mapError(redisUnavailable));
});

export const takePendingConnect = Effect.fn("mcpOAuth.pending.take")(function* (state: string) {
  const redis = yield* RedisClientService;

  if (!MCP_OAUTH_STATE_PATTERN.test(state)) return Option.none<PendingConnect>();

  const raw = yield* redis.get(pendingKey(state)).pipe(Effect.mapError(redisUnavailable));

  if (raw === null) return Option.none<PendingConnect>();

  const deleted = yield* redis.delete(pendingKey(state)).pipe(Effect.mapError(redisUnavailable));

  if (deleted !== 1) return Option.none<PendingConnect>();

  return yield* Schema.decodeUnknown(PendingConnectJson)(raw).pipe(Effect.option);
});

export const peekPendingConnect = Effect.fn("mcpOAuth.pending.peek")(function* (state: string) {
  const redis = yield* RedisClientService;

  if (!MCP_OAUTH_STATE_PATTERN.test(state)) return Option.none<PendingConnect>();

  const raw = yield* redis.get(pendingKey(state)).pipe(Effect.mapError(redisUnavailable));

  if (raw === null) return Option.none<PendingConnect>();

  return yield* Schema.decodeUnknown(PendingConnectJson)(raw).pipe(Effect.option);
});
