/**
 * Pure paid-lifecycle logic for marketing signals. Kept free of Effect/Loops/DB
 * so it can be unit-tested in isolation. The Loops write + event emission that
 * consume these results live in {@link ./syncPaidStatus}.
 *
 * Billable status set mirrors the product paid gate
 * (`apps/backend/src/schema/subscription.ts` `BILLABLE_SUBSCRIPTION_STATUSES`);
 * keep them in sync if Stripe statuses that count as "paying" change.
 */
import { isPresent } from "@/services/marketing/properties";

const BILLABLE_STATUSES = new Set<string>(["active", "past_due"]);

export interface SubscriptionLike {
  status?: string | null;
  stripeSubscriptionId?: string | null;
  plan?: string | null;
  createdAt?: Date | string | number | null;
  updatedAt?: Date | string | number | null;
}

export interface PaidSubscriptionState {
  /** A currently-billable real Stripe subscription exists for the org. */
  isPaid: boolean;
  /** The org has ever had a real Stripe subscription (a `stripeSubscriptionId`). */
  hadRealSubscription: boolean;
  /** Plan of the billable sub when paid, else the most recent real sub's plan. */
  plan: string | null;
}

export interface MarketingContactState {
  isPaying?: string | number | boolean | null;
  churnedAt?: string | number | boolean | null;
}

export type PaidTransitionEvent =
  | { name: "userChurned" }
  | { name: "userResubscribed"; plan: string };

export interface PaidTransition {
  /** Overwrite bag for `loops.updateContact` (nulls clear a property). */
  properties: {
    isPaying?: boolean;
    plan?: string;
    churnedAt?: string | null;
    resubscribedAt?: string | null;
  };
  event: PaidTransitionEvent | null;
}

const timestamp = (subscription: SubscriptionLike) =>
  new Date(subscription.updatedAt ?? subscription.createdAt ?? 0).getTime();

const mostRecent = (subscriptions: readonly SubscriptionLike[]) =>
  [...subscriptions].sort((a, b) => timestamp(b) - timestamp(a))[0];

const isBillable = (subscription: SubscriptionLike) =>
  !!subscription.stripeSubscriptionId &&
  !!subscription.status &&
  BILLABLE_STATUSES.has(subscription.status);

/**
 * Collapses an org's subscription rows into the marketing-relevant paid state:
 * whether a real Stripe subscription is currently billable, whether one ever
 * existed, and the plan to attribute.
 */
export const resolvePaidSubscriptionState = (
  subscriptions: readonly SubscriptionLike[],
): PaidSubscriptionState => {
  const realSubscriptions = subscriptions.filter((s) => !!s.stripeSubscriptionId);
  const currentBillable = mostRecent(realSubscriptions.filter(isBillable));
  const lastReal = mostRecent(realSubscriptions);

  return {
    isPaid: !!currentBillable,
    hadRealSubscription: realSubscriptions.length > 0,
    plan: (currentBillable ?? lastReal)?.plan ?? null,
  };
};

/**
 * Maps the current paid state + existing Loops contact to the contact mutation
 * and (optional) event. Preserves the documented `isPaying is empty` semantics:
 * never written for trialing / never-converted orgs. `churnedAt` /
 * `resubscribedAt` are overwrite and cleared on the opposite transition, so the
 * paid cycle can repeat. `userConverted` (first conversion) is owned by the
 * separate once-job, never emitted here.
 */
export const resolveMarketingPaidTransition = (
  state: PaidSubscriptionState,
  contact: MarketingContactState | undefined,
  now: string = new Date().toISOString(),
): PaidTransition => {
  // Trialing / never had a real subscription: leave isPaying empty.
  if (!state.hadRealSubscription) return { properties: {}, event: null };

  const planProp = state.plan ? { plan: state.plan } : {};
  const wasChurned = isPresent(contact?.churnedAt);

  if (state.isPaid) {
    if (wasChurned) {
      return {
        properties: { isPaying: true, ...planProp, churnedAt: null, resubscribedAt: now },
        event: { name: "userResubscribed", plan: state.plan ?? "" },
      };
    }

    return { properties: { isPaying: true, ...planProp }, event: null };
  }

  // Had a real subscription but it is no longer billable → churned.
  if (wasChurned) {
    // Already recorded as churned; stay idempotent and don't re-emit.
    return { properties: { isPaying: false }, event: null };
  }

  return { properties: { isPaying: false, churnedAt: now }, event: { name: "userChurned" } };
};
