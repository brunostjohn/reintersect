import { Config, Duration } from "effect";

export type ActivitySummaryBudget = "generate" | "atCap" | "tooSoon";

export interface ActivitySummaryBudgetOptions {
  readonly generationCount: number;
  readonly lastSummaryAt: number | null;
  readonly now: number;
  readonly cap: number;
  readonly minInterval: Duration.Duration;
}

export const activitySummaryBudgetOf = ({
  generationCount,
  lastSummaryAt,
  now,
  cap,
  minInterval,
}: ActivitySummaryBudgetOptions): ActivitySummaryBudget => {
  if (generationCount >= cap) return "atCap";

  if (lastSummaryAt !== null && now - lastSummaryAt < Duration.toMillis(minInterval)) {
    return "tooSoon";
  }

  return "generate";
};

export const ActivitySummaryBudgetConfig = Config.all({
  cap: Config.integer("ACTIVITY_SUMMARY_CAP").pipe(Config.withDefault(5)),
  minInterval: Config.duration("ACTIVITY_SUMMARY_MIN_INTERVAL").pipe(
    Config.withDefault(Duration.minutes(10)),
  ),
});
