import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomeCircleMembership, HomeTeam } from "@/components/home/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { CIRCLE_COPY_LINK_LABEL, copyCircleLink } from "@/components/circles/circleLinkActions";
import { circleNotificationItems } from "@/components/circles/circleNotificationItems";
import { useCircleNotificationActions } from "@/components/circles/useCircleNotificationMenu";
import { useLeaveCircle } from "@/components/circles/useLeaveCircle";
import { favouriteSection, menuSection } from "@/components/home/homeMenuSections";
import { runMutation } from "@/lib/runMutation";

interface CircleRowMenuOptions {
  team: HomeTeam;
  membership: HomeCircleMembership;
  unread: boolean;
  favourites: Favourites;
  placement?: FavouritePlacement;
}

export const useCircleRowMenu = ({
  team,
  membership,
  unread,
  favourites,
  placement,
}: CircleRowMenuOptions) => {
  const router = useRouter();
  const z = useZero();
  const [streams] = useQuery(queries.appStreams.forCircle({ teamId: team.id }));
  const notifications = useCircleNotificationActions({ membership, slug: team.slug, streams });
  const leave = useLeaveCircle();
  const canManage = membership.role === "owner" || membership.role === "admin";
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
    onPress: () =>
      runMutation(z.mutate(mutators.teamMember.markAllActivityRead({ teamId: team.id }))),
  };
  const leaveItem: NativeMenuItem = {
    destructive: true,
    icon: "log-out",
    label: m.circles_actions_leave_circle(),
    onPress: () => leave(team.id),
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
        ? circleNotificationItems({
            notifications,
            onChooseStreams: () => router.push(`${settingsPath}/notifications`),
          })
        : [],
    ),
    ...menuSection(team.visibility === "public" ? [] : [leaveItem]),
  ];
};
