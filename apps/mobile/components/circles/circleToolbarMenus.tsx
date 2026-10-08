import type { useCircleNotificationActions } from "@/components/circles/useCircleNotificationMenu";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import {
  CIRCLE_MUTE_PRESETS,
  CIRCLE_NOTIFICATION_MODES,
} from "@/components/circles/useCircleNotificationMenu";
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

export const muteMenu = (notifications: CircleNotifications) =>
  notifications.muted ? (
    <Stack.Toolbar.MenuAction
      icon={NATIVE_ICONS.bell}
      iconRenderingMode="template"
      subtitle={notifications.muteDescription}
      onPress={() => notifications.setMute(null)}
    >
      {m.circles_mute_unmute()}
    </Stack.Toolbar.MenuAction>
  ) : (
    <Stack.Toolbar.Menu
      title={m.circles_mute_mute()}
      icon={NATIVE_ICONS["bell-off"]}
      iconRenderingMode="template"
    >
      <Stack.Toolbar.Menu inline>
        {CIRCLE_MUTE_PRESETS.slice(0, -1).map((option) => (
          <Stack.Toolbar.MenuAction
            key={option.preset}
            onPress={() => notifications.setMute(option.preset)}
          >
            {option.label}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
      {CIRCLE_MUTE_PRESETS.slice(-1).map((option) => (
        <Stack.Toolbar.MenuAction
          key={option.preset}
          onPress={() => notifications.setMute(option.preset)}
        >
          {option.label}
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
