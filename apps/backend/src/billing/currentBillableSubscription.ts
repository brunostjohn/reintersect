import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { DbError, UnpaidError } from "#errors/index";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";

const currentBillableSubscriptionWhere = (orgId: string, now = new Date()) => ({
  referenceId: orgId,
  OR: [
    { status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
    { status: "trialing", trialEnd: { gt: now } },
  ],
});

const findCurrentBillableSubscriptionRow = Effect.fn("billing.findCurrentBillableSubscriptionRow")(
  function* (orgId: string) {
    const db = yield* PrismaService;

    return yield* db.subscription
      .findFirst({
        where: currentBillableSubscriptionWhere(orgId),
        orderBy: { createdAt: "desc" },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to get subscription" })));
  },
);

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
