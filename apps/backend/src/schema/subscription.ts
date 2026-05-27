import { Duration, Option, Schema } from "effect";
import { DateOrDateString } from "@/schema/date";

export const AUTO_TRIAL_DAYS = 30;
export const TRIAL_ENDING_SOON_DAYS = 7;
export const BILLABLE_SUBSCRIPTION_STATUSES = ["active", "past_due"] as const;
const BILLABLE_SUBSCRIPTION_STATUS_SET = new Set<string>(BILLABLE_SUBSCRIPTION_STATUSES);

export const SubscriptionSchema = Schema.Struct({
  id: Schema.String,
  billingInterval: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  plan: Schema.String,
  priceId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  referenceId: Schema.String,
  stripeCustomerId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  stripeSubscriptionId: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  status: Schema.optional(Schema.Union(Schema.String, Schema.Null)),
  periodStart: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  periodEnd: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  cancelAtPeriodEnd: Schema.optional(Schema.Union(Schema.Boolean, Schema.Null)),
  cancelAt: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  canceledAt: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  endedAt: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  seats: Schema.optional(Schema.Union(Schema.Number, Schema.Null)),
  trialStart: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  trialEnd: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  createdAt: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
  updatedAt: Schema.optional(Schema.Union(DateOrDateString, Schema.Null)),
});

export type Subscription = Schema.Schema.Type<typeof SubscriptionSchema>;

const SUBSCRIPTION_STATUS_PRIORITY: Record<string, number> = {
  active: 0,
  past_due: 1,
  trialing: 2,
};

export const getTrialAwareCacheExpiry = (
  subscription: { status?: string | null; trialEnd?: Date | string | null },
  maxExpiry: Duration.Duration,
) => {
  if (subscription.status !== "trialing" || !subscription.trialEnd) return Option.some(maxExpiry);

  const trialEnd =
    subscription.trialEnd instanceof Date ? subscription.trialEnd : new Date(subscription.trialEnd);
  const remainingTrialMs = trialEnd.getTime() - Date.now();

  if (remainingTrialMs <= 0) return Option.none<Duration.Duration>();

  return Option.some(Duration.millis(Math.min(Duration.toMillis(maxExpiry), remainingTrialMs)));
};

export const isTrialingSubscriptionActive = (subscription: {
  trialEnd?: Date | number | string | null;
  status?: string | null;
}) => {
  if (subscription.status !== "trialing" || !subscription.trialEnd) return false;

  return new Date(subscription.trialEnd).getTime() > Date.now();
};

export const isUsableSubscription = (subscription: {
  status?: string | null;
  trialEnd?: Date | number | string | null;
}) => {
  if (subscription.status && BILLABLE_SUBSCRIPTION_STATUS_SET.has(subscription.status)) return true;

  return isTrialingSubscriptionActive(subscription);
};

export const selectUsableSubscription = <
  T extends {
    createdAt?: Date | number | string | null;
    status?: string | null;
    stripeSubscriptionId?: string | null;
    trialEnd?: Date | number | string | null;
    updatedAt?: Date | number | string | null;
  },
>(
  subscriptions: T[],
) =>
  [...subscriptions].filter(isUsableSubscription).sort((a, b) => {
    const statusDelta =
      SUBSCRIPTION_STATUS_PRIORITY[a.status ?? ""] - SUBSCRIPTION_STATUS_PRIORITY[b.status ?? ""];

    if (statusDelta !== 0) return statusDelta;

    if (a.stripeSubscriptionId && !b.stripeSubscriptionId) return -1;
    if (!a.stripeSubscriptionId && b.stripeSubscriptionId) return 1;

    const aDate = new Date(a.updatedAt ?? a.createdAt ?? 0).getTime();
    const bDate = new Date(b.updatedAt ?? b.createdAt ?? 0).getTime();
    return bDate - aDate;
  })[0];
