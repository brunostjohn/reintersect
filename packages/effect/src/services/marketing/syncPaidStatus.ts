import type { Loops } from "@/services/loops";
import type { SubscriptionLike } from "@/services/marketing/paidTransition";
import type { UserLike } from "@/services/marketing/types";
import { Effect } from "effect";
import { captureEvent } from "@/services/marketing/captureEvent";
import {
  resolveMarketingPaidTransition,
  resolvePaidSubscriptionState,
} from "@/services/marketing/paidTransition";

export interface SyncPaidStatusOptions {
  user: UserLike;
  subscriptions: readonly SubscriptionLike[];
}

/**
 * Reconciles the workspace owner's Loops contact with the org's current paid
 * state: writes `isPaying`/`plan`, sets/clears `churnedAt`/`resubscribedAt`, and
 * emits `userChurned` / `userResubscribed` on transitions. Idempotent — repeated
 * webhook-driven calls collapse to the same contact state and re-emit nothing.
 */
export const syncPaidStatus = Effect.fn("MarketingService.syncPaidStatus")(function* (
  { user, subscriptions }: SyncPaidStatusOptions,
  loops: Loops,
) {
  const state = resolvePaidSubscriptionState(subscriptions);

  const [existingContact] = yield* loops.findContact({ userId: user.id });

  const transition = resolveMarketingPaidTransition(
    state,
    existingContact
      ? { isPaying: existingContact.isPaying, churnedAt: existingContact.churnedAt }
      : undefined,
  );

  yield* loops.updateContactIfPresent({
    userId: user.id,
    email: user.email,
    properties: { ...transition.properties },
  });

  if (transition.event?.name === "userChurned") {
    yield* captureEvent("userChurned", { user }, loops);
  }

  if (transition.event?.name === "userResubscribed") {
    yield* captureEvent("userResubscribed", { user, plan: transition.event.plan }, loops);
  }
});
