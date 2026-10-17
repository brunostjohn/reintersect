import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import {
  appStreamsSection,
  notificationModesSection,
} from "@/components/circles/circleToolbarMenus";
import { useCircleActionsMenu } from "@/components/circles/useCircleActionsMenu";
import { useCircleNotificationMenu } from "@/components/circles/useCircleNotificationMenu";
import { notificationMuteToolbarMenu } from "@/components/notifications/notificationMuteToolbarMenu";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export interface CircleToolbarProps {
  slug: string;
  circle: Circle | undefined;
  onBookmarkEditor: (mode: BookmarkEditorMode) => void;
}

export const CircleToolbar = ({ slug, circle, onBookmarkEditor }: CircleToolbarProps) => {
  const notifications = useCircleNotificationMenu({ slug, teamId: circle?.id });
  const actions = useCircleActionsMenu({ circle, onBookmarkEditor, slug });

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS[notifications.icon]}
        iconRenderingMode="template"
        accessibilityLabel={m.circles_notification_settings()}
        disabled={!(circle && notifications.ready)}
      >
        {notificationModesSection(notifications, m.common_labels_notifications())}
        {notificationMuteToolbarMenu(notifications)}
        {appStreamsSection(notifications, true)}
      </Stack.Toolbar.Menu>
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS.ellipsis}
        iconRenderingMode="template"
        accessibilityLabel={m.circles_actions_more()}
        disabled={!actions.ready}
      >
        <Stack.Toolbar.Menu inline hidden={!actions.canFavourite}>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS[actions.saved ? "heart-off" : "heart"]}
            iconRenderingMode="template"
            onPress={actions.toggleFavourite}
          >
            {actions.favouriteLabel}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Menu inline>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS["user-plus"]}
            iconRenderingMode="template"
            hidden={!actions.canAddMembers}
            onPress={actions.addMembers}
          >
            {m.circles_actions_add_members()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS.bookmark}
            iconRenderingMode="template"
            hidden={!actions.canManage}
            disabled={!actions.canAddBookmark}
            onPress={actions.addBookmark}
          >
            {m.circles_bookmarks_add()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS["folder-plus"]}
            iconRenderingMode="template"
            hidden={!actions.canManage}
            onPress={actions.newFolder}
          >
            {m.circles_bookmarks_new_folder()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS.settings}
            iconRenderingMode="template"
            onPress={actions.openSettings}
          >
            {actions.settingsLabel}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS.blocks}
            iconRenderingMode="template"
            hidden={!actions.canManage}
            onPress={actions.addApp}
          >
            {m.circles_apps_empty_add()}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS.copy}
            iconRenderingMode="template"
            onPress={actions.copyLink}
          >
            {actions.copyLabel}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Menu inline hidden={!notifications.ready}>
          {notificationMuteToolbarMenu(notifications)}
          <Stack.Toolbar.Menu
            title={m.common_labels_notifications()}
            icon={NATIVE_ICONS["sliders-horizontal"]}
            iconRenderingMode="template"
          >
            {notificationModesSection(notifications)}
            {appStreamsSection(notifications, false)}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Menu inline hidden={!actions.canLeave}>
          <Stack.Toolbar.MenuAction
            icon={NATIVE_ICONS["log-out"]}
            iconRenderingMode="template"
            destructive={actions.leaveDestructive}
            onPress={actions.leave}
          >
            {m.circles_actions_leave_circle()}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
};
