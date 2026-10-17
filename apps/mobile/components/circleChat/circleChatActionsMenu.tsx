import type { useCircleActionsMenu } from "@/components/circles/useCircleActionsMenu";
import type { useCircleNotificationMenu } from "@/components/circles/useCircleNotificationMenu";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import {
  appStreamsSection,
  notificationModesSection,
} from "@/components/circles/circleToolbarMenus";
import { notificationMuteToolbarMenu } from "@/components/notifications/notificationMuteToolbarMenu";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { renderToolbarMenuItems } from "./toolbarMenuItems";

export interface CircleChatCall {
  readonly pending: boolean;
  readonly start: () => void;
}

interface CircleBookmarksMenu {
  readonly title: string;
  readonly items: ReadonlyArray<NativeMenuItem>;
}

interface CircleAboutMenuAction {
  readonly label: string;
  readonly open: () => void;
}

interface CircleActionsMenuOptions {
  readonly actions: ReturnType<typeof useCircleActionsMenu>;
  readonly notifications: ReturnType<typeof useCircleNotificationMenu>;
  readonly bookmarks: CircleBookmarksMenu;
  readonly call: CircleChatCall | undefined;
  readonly about: CircleAboutMenuAction;
  readonly hidden?: boolean;
}

export const circleActionsMenu = ({
  actions,
  notifications,
  bookmarks,
  call,
  about,
  hidden = false,
}: CircleActionsMenuOptions) => (
  <Stack.Toolbar.Menu
    icon={NATIVE_ICONS.ellipsis}
    iconRenderingMode="template"
    accessibilityLabel={m.circles_actions_more()}
    hidden={hidden}
  >
    <Stack.Toolbar.Menu inline>
      <Stack.Toolbar.Menu
        title={bookmarks.title}
        icon={NATIVE_ICONS.bookmark}
        iconRenderingMode="template"
      >
        {renderToolbarMenuItems(bookmarks.items)}
      </Stack.Toolbar.Menu>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS.phone}
        iconRenderingMode="template"
        hidden={call === undefined}
        disabled={call?.pending === true}
        onPress={call?.start}
      >
        {m.calls_action_start()}
      </Stack.Toolbar.MenuAction>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS.info}
        iconRenderingMode="template"
        onPress={about.open}
      >
        {about.label}
      </Stack.Toolbar.MenuAction>
    </Stack.Toolbar.Menu>
    <Stack.Toolbar.Menu inline hidden={!(actions.ready && actions.canFavourite)}>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS[actions.saved ? "heart-off" : "heart"]}
        iconRenderingMode="template"
        onPress={actions.toggleFavourite}
      >
        {actions.favouriteLabel}
      </Stack.Toolbar.MenuAction>
    </Stack.Toolbar.Menu>
    <Stack.Toolbar.Menu inline hidden={!actions.ready}>
      <Stack.Toolbar.MenuAction
        icon={NATIVE_ICONS["user-plus"]}
        iconRenderingMode="template"
        hidden={!actions.canAddMembers}
        onPress={actions.addMembers}
      >
        {m.circles_actions_add_members()}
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
);
