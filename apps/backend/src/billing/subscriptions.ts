import { PrismaService } from "@reintersect/database";
import { and, eq, Member, sql } from "@reintersect/database/drizzle";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { drizzle } from "@/db";
import { DbError, UnpaidError } from "@/errors";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "@/schema";

export const betterAuthOrganizationCacheKey = (userId: string, orgId: string) =>
  `reintersect::{better-auth}::organization::${userId}::${orgId}`;

export const countActiveOrganizationMembers = async (organizationId: string) => {
  const [{ count }] = await drizzle
    .select({ count: sql<number>`count(*)::int` })
    .from(Member)
    .where(and(eq(Member.organizationId, organizationId), eq(Member.deactivated, false)));

  return Math.max(count ?? 0, 1);
};

export const currentBillableSubscriptionWhere = (orgId: string, now = new Date()) => ({
  referenceId: orgId,
  OR: [
    { status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
    { status: "trialing", trialEnd: { gt: now } },
  ],
});

export const findCurrentBillableSubscriptionRow = Effect.fn(
  "billing.findCurrentBillableSubscriptionRow",
)(function* (orgId: string) {
  const db = yield* PrismaService;

  return yield* db.subscription
    .findFirst({
      where: currentBillableSubscriptionWhere(orgId),
      orderBy: { createdAt: "desc" },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to get subscription" })));
});

export const assertCurrentBillableSubscriptionRow = Effect.fn(
  "billing.assertCurrentBillableSubscriptionRow",
)(function* (orgId: string) {
  return yield* findCurrentBillableSubscriptionRow(orgId).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.mapError(
      () => new UnpaidError({ message: "Organization does not have a current subscription" }),
    ),
  );
});

export const invalidateBetterAuthOrganizationCache = Effect.fn(
  "billing.invalidateBetterAuthOrganizationCache",
)(function* (userId: string, orgId: string) {
  const redis = yield* RedisClientService;
  yield* redis.delete(betterAuthOrganizationCacheKey(userId, orgId));
});
