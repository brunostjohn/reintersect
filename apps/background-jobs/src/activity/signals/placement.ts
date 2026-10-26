import type { ActivityReason, ActivityTier, ActivityVerb } from "@reintersect/effect/schema";

export interface Placement {
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb | null;
  readonly target: string | null;
}

export const placementFor = (memberId: string, placement: Placement) => ({
  memberId,
  ...placement,
});
