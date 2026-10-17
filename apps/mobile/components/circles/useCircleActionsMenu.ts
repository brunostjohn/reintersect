import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { CIRCLE_COPY_LINK_LABEL, copyCircleLink } from "@/components/circles/circleLinkActions";
import { circleLeaveKind, useLeaveCircle } from "@/components/circles/useLeaveCircle";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { runMutation } from "@/lib/runMutation";

interface CircleActionsMenuOptions {
  slug: string;
  circle: Circle | undefined;
  onBookmarkEditor: (mode: BookmarkEditorMode) => void;
}

export const useCircleActionsMenu = ({
  slug,
  circle,
  onBookmarkEditor,
}: CircleActionsMenuOptions) => {
  const router = useRouter();
  const z = useZero();
  const favourites = useFavouriteActions();
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const teamId = circle?.id;
  const visibility = circle?.visibility;
  const bookmarkCount = circle?.bookmarks.length ?? 0;
  const role = membership?.role;
  const canManage = role === "owner" || role === "admin";
  const saved = teamId !== undefined && favourites.rowFor({ _tag: "team", teamId }) !== undefined;

  const leaveCircle = useLeaveCircle(() => router.dismissTo("/"));
  const leaveKind =
    circle && membership
      ? circleLeaveKind({
          joinPolicy: circle.joinPolicy,
          joined: membership.joinedAt != null,
          visibility: circle.visibility,
        })
      : "none";

  return {
    addMembers: () =>
      router.push({ params: { add: "1", slug }, pathname: "/circle/[slug]/settings/members" }),
    addApp: () =>
      router.push({ params: { new: "1", slug }, pathname: "/circle/[slug]/settings/apps" }),
    addBookmark: () => onBookmarkEditor({ kind: "addLink", parentId: null }),
    canAddBookmark: bookmarkCount < TEAM_BOOKMARK_LIMIT,
    canAddMembers: canManage && visibility === "private",
    canFavourite: favourites.ready && teamId !== undefined,
    canLeave: leaveKind !== "none",
    canManage,
    copyLabel: CIRCLE_COPY_LINK_LABEL,
    copyLink: () => copyCircleLink(slug),
    favouriteLabel: saved ? m.mobile_home_favourites_remove() : m.sidebar_favourites_add(),
    leave: () => {
      if (teamId !== undefined) leaveCircle({ kind: leaveKind, teamId, owner: role === "owner" });
    },
    leaveDestructive: leaveKind === "confirm",
    newFolder: () => onBookmarkEditor({ kind: "addFolder" }),
    openSettings: () => router.push(`/circle/${slug}/settings`),
    ready: teamId !== undefined && membership !== undefined,
    saved,
    settingsLabel: m.circles_actions_circle_settings(),
    toggleFavourite: () => {
      if (teamId === undefined) return;

      const target = { _tag: "team" as const, teamId };

      if (saved) {
        runMutation(z.mutate(mutators.favourite.remove({ target })));
        return;
      }
      runMutation(z.mutate(mutators.favourite.add({ id: createId(), target, position: "" })));
    },
  };
};
