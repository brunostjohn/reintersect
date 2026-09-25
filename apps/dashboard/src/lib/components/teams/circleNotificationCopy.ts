import type { TeamNotificationMode } from "@reintersect/zero/mutations";
import type { CircleNotificationMute } from "$lib/hooks";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";

export interface CircleNotificationModeCopy {
  readonly value: TeamNotificationMode;
  readonly title: string;
  readonly description: string;
}

export const CIRCLE_NOTIFICATION_MODES: ReadonlyArray<CircleNotificationModeCopy> = [
  {
    value: "all",
    title: m.circles_notification_mode_all_title(),
    description: m.circles_notification_mode_all_description(),
  },
  {
    value: "relevant",
    title: m.circles_notification_mode_relevant_title(),
    description: m.circles_notification_mode_relevant_description(),
  },
];

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

const timeFormatter = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  weekday: "short",
});

export const describeCircleMute = (circleMute: CircleNotificationMute) => {
  if (circleMute.mutedUntil === null) return m.circles_mute_until_turned_on();

  const originalDuration =
    circleMute.mutedAt === null ? 0 : circleMute.mutedUntil - circleMute.mutedAt;
  const formatter = originalDuration >= ONE_DAY_MILLIS ? dateFormatter : timeFormatter;

  return m.circles_mute_until({ time: formatter.format(circleMute.mutedUntil) });
};
