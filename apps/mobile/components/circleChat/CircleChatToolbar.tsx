import type { ReactElement } from "react";
import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import type { CircleChatCall } from "./circleChatActionsMenu";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useCircleActionsMenu } from "@/components/circles/useCircleActionsMenu";
import { useCircleBookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import { useCircleNotificationMenu } from "@/components/circles/useCircleNotificationMenu";
import { captureMobileEvent } from "@/lib/analytics";
import { bookmarkLinkCount, bookmarkMenuItems } from "./circleBookmarkItems";
import { circleActionsMenu } from "./circleChatActionsMenu";

const NO_LEADING_ITEMS: ReadonlyArray<ReactElement> = [];

export interface CircleChatToolbarProps {
  readonly slug: string;
  readonly circle: Circle;
  readonly aboutName: string;
  readonly call: CircleChatCall | undefined;
  readonly leadingItems?: ReadonlyArray<ReactElement>;
  readonly onAbout: () => void;
  readonly onBookmarkEditor: (mode: BookmarkEditorMode) => void;
}

export const CircleChatToolbar = ({
  slug,
  circle,
  aboutName,
  call,
  leadingItems = NO_LEADING_ITEMS,
  onAbout,
  onBookmarkEditor,
}: CircleChatToolbarProps) => {
  const teamId = circle.id;
  const notifications = useCircleNotificationMenu({ slug, teamId });
  const actions = useCircleActionsMenu({ circle, onBookmarkEditor, slug });
  const { rows, canManage, atLimit, openLink } = useCircleBookmarkActions({ slug, teamId });
  const count = bookmarkLinkCount(rows);
  const bookmarkItems = bookmarkMenuItems({
    rows,
    canManage,
    atLimit,
    onOpen: (row) => {
      captureMobileEvent("circle_bookmark_opened", {
        target_circle_id: teamId,
        bookmark_id: row.id,
        bookmark_surface: "header",
      });
      openLink(row);
    },
    onAdd: () => onBookmarkEditor({ kind: "addLink", parentId: null }),
    onNewFolder: actions.newFolder,
  });

  return (
    <Stack.Toolbar placement="right">
      {leadingItems}
      {circleActionsMenu({
        actions,
        notifications,
        bookmarks: {
          title:
            count > 0 ? m.circle_about_bookmarks_count({ count }) : m.circles_bookmarks_title(),
          items: bookmarkItems,
        },
        call,
        about: { label: m.circle_about_label({ name: aboutName }), open: onAbout },
        hidden: leadingItems.length > 0,
      })}
    </Stack.Toolbar>
  );
};
