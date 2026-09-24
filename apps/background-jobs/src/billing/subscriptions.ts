import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const BILLABLE_SUBSCRIPTION_STATUSES = ["active", "past_due"] as const;

export const currentBillableSubscriptionWhere = (orgId: string, now = new Date()) => ({
  referenceId: orgId,
  OR: [
    { status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
    { status: "trialing", trialEnd: { gt: now } },
  ],
});

export const organizationIsPaid = Effect.fn("billing.organizationIsPaid")(function* (
  orgId: string,
) {
  const db = yield* PrismaService;

  const paid = yield* db.subscription.count({
    where: { referenceId: orgId, status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
  });

  return paid > 0;
});
