export {
  isTrialingSubscriptionActive,
  selectUsableSubscription,
  TRIAL_ENDING_SOON_DAYS,
} from "@reintersect/backend/schema";

type TrialDate = Date | number | string | null | undefined;

export interface BillingPlanSubscription {
  billingInterval?: string | null;
  cancelAt?: TrialDate;
  periodEnd?: TrialDate;
  plan: string;
  priceId?: string | null;
  status?: string | null;
  stripeSubscriptionId?: string | null;
  trialEnd?: TrialDate;
}

export const getTrialDaysRemaining = (trialEnd: TrialDate) => {
  if (!trialEnd) return null;

  const end = new Date(trialEnd).getTime();
  const remainingMs = end - Date.now();

  return Math.max(0, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));
};

export const isUnsubscribedActiveTrial = (subscription?: BillingPlanSubscription) => {
  const daysRemaining = getTrialDaysRemaining(subscription?.trialEnd);

  return (
    subscription?.status === "trialing" &&
    !subscription.stripeSubscriptionId &&
    daysRemaining !== null &&
    daysRemaining > 0
  );
};
