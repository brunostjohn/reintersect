import { and, eq, Member, sql } from "@reintersect/database/drizzle";
import { makeRedisKeyValueStoreKey } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect } from "effect";
import { drizzle } from "#db";
import { orgAndMemberCacheKey } from "#middleware/org/cache";

export const betterAuthOrganizationCacheKey = (userId: string, orgId: string) =>
  `reintersect::{better-auth}::organization::${userId}::${orgId}`;

export const countActiveOrganizationMembers = async (organizationId: string) => {
  const [{ count }] = await drizzle
    .select({ count: sql<number>`count(*)::int` })
    .from(Member)
    .where(and(eq(Member.organizationId, organizationId), eq(Member.deactivated, false)));

  return Math.max(count ?? 0, 1);
};

export const invalidateBetterAuthOrganizationCache = Effect.fn(
  "billing.invalidateBetterAuthOrganizationCache",
)(function* (userId: string, orgId: string) {
  const redis = yield* RedisClientService;

  yield* redis.delete(betterAuthOrganizationCacheKey(userId, orgId));
  yield* redis.delete(makeRedisKeyValueStoreKey(orgAndMemberCacheKey(orgId, userId)));
});
