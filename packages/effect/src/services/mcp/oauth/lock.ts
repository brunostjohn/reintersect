import type { McpConnectionKey } from "./types";
import { Effect, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { MCP_OAUTH_LOCK_WAIT } from "./constants";
import { McpOAuthStorageError } from "./errors";

class McpOAuthLockTimeout extends Schema.TaggedError<McpOAuthLockTimeout>()(
  "McpOAuthLockTimeout",
  {},
) {}

export const connectionLockKey = ({ connectorId, memberId }: McpConnectionKey) =>
  `mcp-oauth-connection:${connectorId}:${memberId}`;

export const registrationLockKey = (issuer: string) => `mcp-oauth-registration:${issuer}`;

export const withMcpOAuthLock = Effect.fn("mcpOAuth.withLock")(function* <A, E, R>(
  key: string,
  use: Effect.Effect<A, E, R>,
) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(key);

  return yield* Effect.scoped(
    Effect.gen(function* () {
      yield* mutex.awaitLock.pipe(
        Effect.timeout(MCP_OAUTH_LOCK_WAIT),
        Effect.catchTags({
          RedisError: () => Effect.fail(new McpOAuthStorageError({ store: "Redis" })),
          TimeoutException: () => Effect.fail(new McpOAuthLockTimeout()),
          ParseError: Effect.die,
        }),
      );

      return yield* use;
    }),
  );
});
