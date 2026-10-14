import type { NotificationMute } from "$lib/hooks";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";

type NotificationMuteSpan = Pick<NotificationMute, "mutedAt" | "mutedUntil">;

export const NOTIFICATION_MUTE_PRESETS = [
  { label: m.notification_mute_one_hour(), preset: "one_hour" },
  { label: m.notification_mute_eight_hours(), preset: "eight_hours" },
  { label: m.notification_mute_one_day(), preset: "one_day" },
  { label: m.notification_mute_one_week(), preset: "one_week" },
  { label: m.notification_mute_indefinite(), preset: "indefinite" },
] as const;

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

const timeFormatter = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  month: "short",
  weekday: "short",
});

export const describeNotificationMute = ({ mutedAt, mutedUntil }: NotificationMuteSpan) => {
  if (mutedUntil === null) return m.notification_mute_until_turned_on();

  const originalDuration = mutedAt === null ? 0 : mutedUntil - mutedAt;
  const formatter = originalDuration >= ONE_DAY_MILLIS ? dateFormatter : timeFormatter;

  return m.notification_mute_until({ time: formatter.format(mutedUntil) });
};
