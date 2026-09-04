import type { Milestone } from "@reintersect/effect/schema";
import { Context, type Effect } from "effect";

export interface MarketingSchedulingService {
  readonly scheduleActivation: (milestone: Milestone, userId: string) => Effect.Effect<void>;
}

export class MarketingScheduling extends Context.Tag(
  "@reintersect/background-jobs/MarketingScheduling",
)<MarketingScheduling, MarketingSchedulingService>() {}
