import { Option } from "effect";

export interface TrialSubscriptionLike {
  status?: string | null;
  trialEnd?: Date | string | null;
}

export type TrialPhase = "endingSoon" | "ended";
export type TrialEvent = "trialEndingSoon" | "trialEnded";

/**
 * Pure re-validation of a delayed trial-lifecycle job. Returns the event to
 * emit (and the resolved trialEnd) only when the subscription is still trialing
 * and the requested phase matches where we are relative to trialEnd; otherwise
 * none (converted, cancelled, or fired at the wrong time → stay silent).
 */
export const resolveTrialPhaseEvent = (
  subscription: TrialSubscriptionLike | null | undefined,
  phase: TrialPhase,
  now: number = Date.now(),
): Option.Option<{ event: TrialEvent; trialEnd: Date }> => {
  if (!subscription || subscription.status !== "trialing" || !subscription.trialEnd)
    return Option.none();

  const trialEnd = new Date(subscription.trialEnd);
  const trialHasEnded = trialEnd.getTime() <= now;

  if (phase === "endingSoon" && trialHasEnded) return Option.none();
  if (phase === "endingSoon") return Option.some({ event: "trialEndingSoon", trialEnd });

  if (trialHasEnded) return Option.some({ event: "trialEnded", trialEnd });

  return Option.none();
};
