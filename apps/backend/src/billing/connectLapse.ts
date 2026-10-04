import { BackgroundJobs } from "@reintersect/background-jobs";
import { Effect, Option } from "effect";
import { findCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";

export const scheduleConnectSubscriptionLifecycle = Effect.fn(
  "billing.scheduleConnectSubscriptionLifecycle",
)(function* (organizationId: string) {
  const schedule = yield* BackgroundJobs;

  const billable = yield* findCurrentBillableSubscriptionRow(organizationId);

  yield* Effect.annotateCurrentSpan({ organizationId, billable: billable !== null });
  yield* Option.match(Option.fromNullable(billable), {
    onNone: () => schedule("connect-pause-organization", { payload: { organizationId } }),
    onSome: () => schedule("connect-resume-organization", { payload: { organizationId } }),
  });
});
