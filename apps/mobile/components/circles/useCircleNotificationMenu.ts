import type { NotificationMutePreset, TeamNotificationMode } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { isNotificationMuteActive } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { describeNotificationMute } from "@/components/notifications/notificationMute";
import { runMutation } from "@/lib/runMutation";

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
  const ready = membership !== undefined;
  const mutedAt = membership?.notificationsMutedAt ?? null;
  const mutedUntil = membership?.notificationsMutedUntil ?? null;
  const muted = isNotificationMuteActive(
    { notificationsMutedAt: mutedAt, notificationsMutedUntil: mutedUntil },
    Date.now(),
  );
  const mode: TeamNotificationMode = membership?.notificationMode === "all" ? "all" : "relevant";

  const setMode = (next: TeamNotificationMode) => {
    if (next === mode) return;
    runMutation(
      z.mutate(mutators.teamMember.setNotificationMode({ notificationMode: next, teamSlug: slug })),
    );
  };

  const setMute = (preset: NotificationMutePreset | null) =>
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
    muteDescription: describeNotificationMute({ mutedAt, mutedUntil }),
    muted,
    ready,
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
