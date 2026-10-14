import type { NotificationMuteControls } from "@/components/notifications/notificationMute";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { NOTIFICATION_MUTE_PRESETS } from "@/components/notifications/notificationMute";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export const notificationMuteToolbarMenu = (controls: NotificationMuteControls) =>
  controls.muted ? (
    <Stack.Toolbar.MenuAction
      icon={NATIVE_ICONS.bell}
      iconRenderingMode="template"
      subtitle={controls.muteDescription}
      onPress={() => controls.setMute(null)}
    >
      {m.notification_mute_unmute()}
    </Stack.Toolbar.MenuAction>
  ) : (
    <Stack.Toolbar.Menu
      title={m.notification_mute_mute()}
      icon={NATIVE_ICONS["bell-off"]}
      iconRenderingMode="template"
    >
      <Stack.Toolbar.Menu inline>
        {NOTIFICATION_MUTE_PRESETS.slice(0, -1).map((option) => (
          <Stack.Toolbar.MenuAction
            key={option.preset}
            onPress={() => controls.setMute(option.preset)}
          >
            {option.label}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
      {NOTIFICATION_MUTE_PRESETS.slice(-1).map((option) => (
        <Stack.Toolbar.MenuAction
          key={option.preset}
          onPress={() => controls.setMute(option.preset)}
        >
          {option.label}
        </Stack.Toolbar.MenuAction>
      ))}
    </Stack.Toolbar.Menu>
  );
