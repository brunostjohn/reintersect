import type { ActivitySignal, GroupingChannel } from "./types.ts";
import { Duration } from "effect";

export interface ActivitySignalOptions {
  readonly channel: Pick<
    GroupingChannel,
    "activeDaysInWindow" | "recentMessageCount" | "activityCoveredSinceMs"
  >;
  readonly nowMs: number;
  readonly windowDays: number;
}

export const activitySignalOf = ({
  channel,
  nowMs,
  windowDays,
}: ActivitySignalOptions): ActivitySignal => {
  const { activeDaysInWindow, recentMessageCount, activityCoveredSinceMs } = channel;
  const windowStartMs = nowMs - Duration.toMillis(Duration.days(windowDays));

  if (activeDaysInWindow !== null) return activeDaysInWindow > 0 ? "active" : "inactive";
  if (recentMessageCount === null) return "unknown";
  if (recentMessageCount > 0) return "active";
  if (activityCoveredSinceMs !== null && activityCoveredSinceMs <= windowStartMs) return "inactive";

  return "unknown";
};
