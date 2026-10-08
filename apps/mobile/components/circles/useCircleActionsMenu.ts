import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { CIRCLE_COPY_LINK_LABEL, copyCircleLink } from "@/components/circles/circleLinkActions";
import { useLeaveCircle } from "@/components/circles/useLeaveCircle";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";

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
  const favourites = useFavouriteActions();
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const canManage = membership?.role === "owner" || membership?.role === "admin";
  const favouriteTarget = circle ? { _tag: "team" as const, teamId: circle.id } : undefined;
  const saved = favouriteTarget !== undefined && favourites.rowFor(favouriteTarget) !== undefined;

  const leaveCircle = useLeaveCircle(() => router.dismissTo("/"));

  return {
    addMembers: () =>
      router.push({ params: { add: "1", slug }, pathname: "/circle/[slug]/settings/members" }),
    addApp: () =>
      router.push({ params: { new: "1", slug }, pathname: "/circle/[slug]/settings/apps" }),
    addBookmark: () => onBookmarkEditor({ kind: "addLink", parentId: null }),
    canAddBookmark: (circle?.bookmarks.length ?? 0) < TEAM_BOOKMARK_LIMIT,
    canAddMembers: canManage && circle?.visibility === "private",
    canFavourite: favourites.ready && favouriteTarget !== undefined,
    canLeave: circle !== undefined && circle.visibility !== "public",
    canManage,
    copyLabel: CIRCLE_COPY_LINK_LABEL,
    copyLink: () => copyCircleLink(slug),
    favouriteLabel: saved ? m.mobile_home_favourites_remove() : m.sidebar_favourites_add(),
    leave: () => {
      if (circle) leaveCircle(circle.id);
    },
    newFolder: () => onBookmarkEditor({ kind: "addFolder" }),
    openSettings: () => router.push(`/circle/${slug}/settings`),
    ready: circle !== undefined && membership !== undefined,
    saved,
    settingsLabel: m.circles_actions_circle_settings(),
    toggleFavourite: () => {
      if (favouriteTarget) favourites.toggle(favouriteTarget);
    },
  };
};
