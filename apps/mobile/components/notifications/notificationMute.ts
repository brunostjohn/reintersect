import type { NotificationMutePreset } from "@reintersect/zero/mutations";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

export interface NotificationMuteControls {
  muted: boolean;
  muteDescription: string;
  setMute: (preset: NotificationMutePreset | null) => void;
}

interface MuteSpan {
  mutedAt: number | null;
  mutedUntil: number | null;
}

export const NOTIFICATION_MUTE_PRESETS: ReadonlyArray<{
  preset: NotificationMutePreset;
  label: string;
}> = [
  { label: m.notification_mute_one_hour(), preset: "one_hour" },
  { label: m.notification_mute_eight_hours(), preset: "eight_hours" },
  { label: m.notification_mute_one_day(), preset: "one_day" },
  { label: m.notification_mute_one_week(), preset: "one_week" },
  { label: m.notification_mute_indefinite(), preset: "indefinite" },
];

export const describeNotificationMute = ({ mutedAt, mutedUntil }: MuteSpan) => {
  if (mutedUntil === null) return m.notification_mute_until_turned_on();
  const long = mutedAt !== null && mutedUntil - mutedAt >= ONE_DAY_MILLIS;
  const formatter = new Intl.DateTimeFormat(
    undefined,
    long
      ? { day: "numeric", month: "short", weekday: "short" }
      : { hour: "numeric", minute: "2-digit", ...CLOCK_HOUR_OPTIONS },
  );
  return m.notification_mute_until({ time: formatter.format(mutedUntil) });
};

export const notificationMuteMenuItem = (controls: NotificationMuteControls): NativeMenuItem => {
  if (controls.muted) {
    return {
      icon: "bell",
      label: m.notification_mute_unmute(),
      onPress: () => controls.setMute(null),
      subtitle: controls.muteDescription,
    };
  }
  const durations = NOTIFICATION_MUTE_PRESETS.map(
    (option): NativeMenuItem => ({
      label: option.label,
      onPress: () => controls.setMute(option.preset),
    }),
  );
  return {
    icon: "bell-off",
    label: m.notification_mute_mute(),
    submenu: [{ inline: true, label: "", submenu: durations.slice(0, -1) }, ...durations.slice(-1)],
  };
};
