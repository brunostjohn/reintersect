import type { TeamNotificationMode } from "@reintersect/zero/mutations";
import type { CircleNotificationMute } from "$lib/hooks";
import { Duration } from "effect";

export interface CircleNotificationModeCopy {
  readonly value: TeamNotificationMode;
  readonly title: string;
  readonly description: string;
}

export const CIRCLE_NOTIFICATION_MODES: ReadonlyArray<CircleNotificationModeCopy> = [
  { value: "all", title: "All activity", description: "Every post and reply" },
  { value: "relevant", title: "Relevant activity", description: "Mentions and posts you follow" },
];

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

const timeFormatter = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  weekday: "short",
});

export const describeCircleMute = (circleMute: CircleNotificationMute) => {
  if (circleMute.mutedUntil === null) return "Muted until you turn it back on";

  const originalDuration =
    circleMute.mutedAt === null ? 0 : circleMute.mutedUntil - circleMute.mutedAt;
  const formatter = originalDuration >= ONE_DAY_MILLIS ? dateFormatter : timeFormatter;

  return `Muted until ${formatter.format(circleMute.mutedUntil)}`;
};
