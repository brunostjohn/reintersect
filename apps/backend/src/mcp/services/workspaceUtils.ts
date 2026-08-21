import type { McpWorkspaceBinding } from "#mcp/types";
import { PrismaService } from "@reintersect/database";
import { makeRedisKeyValueStoreKey, RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";

const LAST_ORG_KEY_PREFIX = "reintersect::{better-auth}::lastOrg::";

export const activeMember = Effect.fn("mcpWorkspace.activeMember")(function* (
  userId: string,
  organizationId: string,
) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findFirst({
      where: { userId, organizationId, deactivated: false },
      include: { organization: { select: { name: true } } },
    })
    .pipe(
      Effect.mapError(
        (originalError) =>
          new DbError({ message: "Failed to look up workspace membership", originalError }),
      ),
    );

  return Option.fromNullable(member);
});

export const firstActiveMember = Effect.fn("mcpWorkspace.firstActiveMember")(function* (
  userId: string,
) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findFirst({
      where: { userId, deactivated: false },
      orderBy: { createdAt: "asc" },
    })
    .pipe(
      Effect.mapError(
        (originalError) =>
          new DbError({ message: "Failed to look up workspace memberships", originalError }),
      ),
    );

  return Option.fromNullable(member);
});

export const lastOrgHint = Effect.fn("mcpWorkspace.lastOrgHint")(function* (userId: string) {
  const redis = yield* RedisClientService;

  const hinted = yield* redis
    .get(`${LAST_ORG_KEY_PREFIX}${userId}`)
    .pipe(
      Effect.catchAll((error) =>
        Effect.logDebug("Failed to read lastOrg hint", { cause: error }).pipe(Effect.as(null)),
      ),
    );

  return Option.fromNullable(hinted);
});

export const BINDING_KEY_PREFIX = "reintersect::{mcpWorkspace}::";
export const BINDING_CACHE_TTL = Duration.hours(3);

export const bindingKey = (userId: string, clientId: string) =>
  `${BINDING_KEY_PREFIX}${userId}::${clientId}`;

export const cacheBinding = Effect.fn("mcpWorkspace.cacheBinding")(function* (
  clientId: string,
  binding: McpWorkspaceBinding,
) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(makeRedisKeyValueStoreKey(bindingKey(binding.userId, clientId)), JSON.stringify(binding), {
      expire: BINDING_CACHE_TTL,
    })
    .pipe(
      Effect.catchAll((error) =>
        Effect.logDebug("Failed to cache workspace binding", { cause: error }),
      ),
    );
});

export const clearBinding = Effect.fn("mcpWorkspace.clearBinding")(function* (
  userId: string,
  clientId: string,
) {
  const redis = yield* RedisClientService;

  yield* redis
    .delete(makeRedisKeyValueStoreKey(bindingKey(userId, clientId)))
    .pipe(
      Effect.catchAll((error) =>
        Effect.logDebug("Failed to clear cached workspace binding", { cause: error }),
      ),
    );
});

export const persist = Effect.fn("mcpWorkspace.persist")(function* (
  clientId: string,
  binding: McpWorkspaceBinding,
) {
  const db = yield* PrismaService;

  yield* db.mcpWorkspaceSelection
    .upsert({
      where: { userId_clientId: { userId: binding.userId, clientId } },
      create: { userId: binding.userId, clientId, organizationId: binding.orgId },
      update: { organizationId: binding.orgId },
    })
    .pipe(
      Effect.mapError(
        (originalError) =>
          new DbError({ message: "Failed to persist workspace selection", originalError }),
      ),
    );

  yield* cacheBinding(clientId, binding);
});

export const seed = Effect.fn("mcpWorkspace.seed")(function* (userId: string) {
  const hinted = yield* lastOrgHint(userId).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (organizationId) => activeMember(userId, organizationId),
      }),
    ),
  );

  if (Option.isSome(hinted)) {
    return hinted;
  }

  return yield* firstActiveMember(userId);
});
