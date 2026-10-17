import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomeCircleMembership, HomeTeam } from "@/components/home/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { CircleMenuStream } from "./useCircleStreams";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { teamHead } from "@reintersect/zero/helpers";
import { useRouter } from "expo-router";
import { CIRCLE_COPY_LINK_LABEL, copyCircleLink } from "@/components/circles/circleLinkActions";
import { circleNotificationItems } from "@/components/circles/circleNotificationItems";
import { useCircleNotificationActions } from "@/components/circles/useCircleNotificationMenu";
import { circleLeaveKind, useLeaveCircle } from "@/components/circles/useLeaveCircle";
import { favouriteSection, menuSection } from "@/components/home/homeMenuSections";
import { runMutation } from "@/lib/runMutation";
import { withCustomMute } from "./circleMuteMenu";

export interface CircleRowMenuSectionsOptions {
  readonly team: HomeTeam;
  readonly membership: HomeCircleMembership;
  readonly unread: boolean;
  readonly favourites: Favourites;
  readonly placement?: FavouritePlacement;
  readonly chatEnabled: boolean;
  readonly streams: ReadonlyArray<CircleMenuStream>;
  readonly onCustomMute?: () => void;
}

export const useCircleRowMenuSections = ({
  team,
  membership,
  unread,
  favourites,
  placement,
  chatEnabled,
  streams,
  onCustomMute,
}: CircleRowMenuSectionsOptions) => {
  const router = useRouter();
  const z = useZero();
  const notifications = useCircleNotificationActions({ membership, slug: team.slug, streams });
  const leave = useLeaveCircle();
  const chatEntryId =
    chatEnabled && team.kind === "chat" ? teamHead(team).latestStreamEntryId : null;
  const canManage = membership.role === "owner" || membership.role === "admin";
  const leaveKind = circleLeaveKind({
    joinPolicy: team.joinPolicy,
    joined: membership.joinedAt != null,
    visibility: team.visibility,
  });
  const settingsPath = `/circle/${team.slug}/settings` as const;

  const addMembers: NativeMenuItem = {
    icon: "user-plus",
    label: m.circles_actions_add_members(),
    onPress: () =>
      router.push({
        params: { add: "1", slug: team.slug },
        pathname: "/circle/[slug]/settings/members",
      }),
  };
  const addApp: NativeMenuItem = {
    icon: "blocks",
    label: m.circles_apps_empty_add(),
    onPress: () =>
      router.push({
        params: { new: "1", slug: team.slug },
        pathname: "/circle/[slug]/settings/apps",
      }),
  };
  const markRead: NativeMenuItem = {
    icon: "check",
    label: m.common_actions_mark_as_read(),
    onPress: () => {
      runMutation(z.mutate(mutators.teamMember.markAllActivityRead({ teamId: team.id })));
      if (chatEntryId != null) {
        runMutation(
          z.mutate(mutators.circleChat.markRead({ teamId: team.id, entryId: chatEntryId })),
          { silent: true },
        );
      }
    },
  };
  const leaveItem: NativeMenuItem = {
    destructive: leaveKind === "confirm",
    icon: "log-out",
    label: m.circles_actions_leave_circle(),
    onPress: () => leave({ kind: leaveKind, teamId: team.id, owner: membership.role === "owner" }),
  };

  return [
    ...favouriteSection({ favourites, placement, target: { _tag: "team", teamId: team.id } }),
    ...menuSection([
      ...(canManage && team.visibility === "private" ? [addMembers] : []),
      {
        icon: "settings",
        label: m.circles_actions_circle_settings(),
        onPress: () => router.push(settingsPath),
      },
      ...(canManage ? [addApp] : []),
      { icon: "copy", label: CIRCLE_COPY_LINK_LABEL, onPress: () => copyCircleLink(team.slug) },
      ...(unread ? [markRead] : []),
    ]),
    ...menuSection(
      notifications.ready
        ? withCustomMute(
            circleNotificationItems({
              notifications,
              onChooseStreams: () => router.push(`${settingsPath}/notifications`),
            }),
            onCustomMute,
          )
        : [],
    ),
    ...menuSection(leaveKind === "none" ? [] : [leaveItem]),
  ];
};
