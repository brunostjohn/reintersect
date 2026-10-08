import type { TeamNotificationMode, TeamNotificationMutePreset } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { Duration } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";
import { runMutation } from "@/lib/runMutation";

const ONE_DAY_MILLIS = Duration.toMillis(Duration.days(1));

export const CIRCLE_NOTIFICATION_MODES: ReadonlyArray<{
  value: TeamNotificationMode;
  title: string;
  description: string;
}> = [
  {
    description: m.circles_notification_mode_all_description(),
    title: m.circles_notification_mode_all_title(),
    value: "all",
  },
  {
    description: m.circles_notification_mode_relevant_description(),
    title: m.circles_notification_mode_relevant_title(),
    value: "relevant",
  },
];

export const CIRCLE_MUTE_PRESETS: ReadonlyArray<{
  preset: TeamNotificationMutePreset;
  label: string;
}> = [
  { label: m.circles_mute_one_hour(), preset: "one_hour" },
  { label: m.circles_mute_eight_hours(), preset: "eight_hours" },
  { label: m.circles_mute_one_day(), preset: "one_day" },
  { label: m.circles_mute_one_week(), preset: "one_week" },
  { label: m.circles_mute_indefinite(), preset: "indefinite" },
];

interface MuteWindow {
  mutedAt: number | null;
  mutedUntil: number | null;
}

const describeMute = ({ mutedAt, mutedUntil }: MuteWindow) => {
  if (mutedUntil === null) return m.circles_mute_until_turned_on();
  const long = mutedAt !== null && mutedUntil - mutedAt >= ONE_DAY_MILLIS;
  const formatter = new Intl.DateTimeFormat(
    undefined,
    long
      ? { day: "numeric", month: "short", weekday: "short" }
      : { hour: "numeric", minute: "2-digit", ...CLOCK_HOUR_OPTIONS },
  );
  return m.circles_mute_until({ time: formatter.format(mutedUntil) });
};

const notificationIcon = (muted: boolean, mode: TeamNotificationMode) => {
  if (muted) return "bell-off" as const;
  return mode === "all" ? ("bell-ring" as const) : ("bell" as const);
};

interface CircleMembershipNotifications {
  notificationMode: string | null;
  notificationsMutedAt: number | null;
  notificationsMutedUntil: number | null;
}

interface CircleStreamSubscription {
  id: string;
  name: string;
  revokedAt: number | null;
  subscriptions?: { subscribed: boolean } | null;
}

interface CircleNotificationActionsOptions {
  slug: string;
  membership: CircleMembershipNotifications | undefined;
  streams: ReadonlyArray<CircleStreamSubscription> | undefined;
}

export const useCircleNotificationActions = ({
  slug,
  membership,
  streams,
}: CircleNotificationActionsOptions) => {
  const z = useZero();
  const mutedAt = membership?.notificationsMutedAt ?? null;
  const mutedUntil = membership?.notificationsMutedUntil ?? null;
  const muted = mutedAt !== null && (mutedUntil === null || mutedUntil > Date.now());
  const mode: TeamNotificationMode = membership?.notificationMode === "all" ? "all" : "relevant";

  const setMode = (next: TeamNotificationMode) => {
    if (next === mode) return;
    runMutation(
      z.mutate(mutators.teamMember.setNotificationMode({ notificationMode: next, teamSlug: slug })),
    );
  };

  const setMute = (preset: TeamNotificationMutePreset | null) =>
    runMutation(z.mutate(mutators.teamMember.setNotificationMute({ preset, teamSlug: slug })));

  const activeStreams = (streams ?? [])
    .filter((stream) => stream.revokedAt === null)
    .map((stream) => {
      const subscribed = stream.subscriptions?.subscribed ?? true;
      const subscription = subscribed
        ? mutators.appStream.unsubscribe
        : mutators.appStream.subscribe;
      return {
        id: stream.id,
        name: stream.name,
        subscribed,
        toggle: () =>
          runMutation(z.mutate(subscription({ appStreamId: stream.id, id: createId() }))),
      };
    });

  return {
    icon: notificationIcon(muted, mode),
    mode,
    muteDescription: describeMute({ mutedAt, mutedUntil }),
    muted,
    ready: membership !== undefined,
    setMode,
    setMute,
    streams: activeStreams,
  };
};

interface CircleNotificationMenuOptions {
  slug: string;
  teamId: string | undefined;
}

export const useCircleNotificationMenu = ({ slug, teamId }: CircleNotificationMenuOptions) => {
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const [streams] = useQuery(teamId !== undefined && queries.appStreams.forCircle({ teamId }));
  return useCircleNotificationActions({ membership, slug, streams });
};
