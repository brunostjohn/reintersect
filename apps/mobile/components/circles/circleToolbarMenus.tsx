import type { useCircleNotificationActions } from "@/components/circles/useCircleNotificationMenu";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { CIRCLE_NOTIFICATION_MODES } from "@/components/circles/useCircleNotificationMenu";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

type CircleNotifications = ReturnType<typeof useCircleNotificationActions>;

export const notificationModesSection = (notifications: CircleNotifications, title?: string) => (
  <Stack.Toolbar.Menu inline title={title}>
    {CIRCLE_NOTIFICATION_MODES.map((mode) => (
      <Stack.Toolbar.MenuAction
        key={mode.value}
        isOn={notifications.mode === mode.value}
        subtitle={mode.description}
        onPress={() => notifications.setMode(mode.value)}
      >
        {mode.title}
      </Stack.Toolbar.MenuAction>
    ))}
  </Stack.Toolbar.Menu>
);

export const appStreamsSection = (notifications: CircleNotifications, nested: boolean) => (
  <Stack.Toolbar.Menu
    inline={!nested}
    title={m.circles_apps_label()}
    icon={nested ? NATIVE_ICONS.blocks : undefined}
    iconRenderingMode="template"
    hidden={notifications.streams.length === 0}
  >
    {notifications.streams.map((stream) => (
      <Stack.Toolbar.MenuAction key={stream.id} isOn={stream.subscribed} onPress={stream.toggle}>
        {stream.name}
      </Stack.Toolbar.MenuAction>
    ))}
  </Stack.Toolbar.Menu>
);
