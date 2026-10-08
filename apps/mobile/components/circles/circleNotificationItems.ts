import type { useCircleNotificationActions } from "@/components/circles/useCircleNotificationMenu";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import {
  CIRCLE_MUTE_PRESETS,
  CIRCLE_NOTIFICATION_MODES,
} from "@/components/circles/useCircleNotificationMenu";

const MAX_INLINE_STREAMS = 5;

type CircleNotifications = ReturnType<typeof useCircleNotificationActions>;

interface CircleNotificationItemsOptions {
  notifications: CircleNotifications;
  onChooseStreams: () => void;
}

const muteItem = (notifications: CircleNotifications): NativeMenuItem => {
  if (notifications.muted) {
    return {
      icon: "bell",
      label: m.circles_mute_unmute(),
      onPress: () => notifications.setMute(null),
      subtitle: notifications.muteDescription,
    };
  }
  const durations = CIRCLE_MUTE_PRESETS.map(
    (option): NativeMenuItem => ({
      label: option.label,
      onPress: () => notifications.setMute(option.preset),
    }),
  );
  return {
    icon: "bell-off",
    label: m.circles_mute_mute(),
    submenu: [{ inline: true, label: "", submenu: durations.slice(0, -1) }, ...durations.slice(-1)],
  };
};

const streamItems = ({ notifications, onChooseStreams }: CircleNotificationItemsOptions) => {
  const { streams } = notifications;
  if (streams.length === 0) return [];
  const items: NativeMenuItem[] =
    streams.length > MAX_INLINE_STREAMS
      ? [
          {
            label: m.circles_apps_notifications_choose(),
            onPress: onChooseStreams,
            subtitle: m.circles_apps_notifications_subscribed_count({
              subscribed: streams.filter((stream) => stream.subscribed).length,
              total: streams.length,
            }),
          },
        ]
      : streams.map((stream) => ({
          checked: stream.subscribed,
          label: stream.name,
          onPress: stream.toggle,
        }));
  return [{ inline: true, label: m.circles_apps_label(), submenu: items }];
};

export const circleNotificationItems = (
  options: CircleNotificationItemsOptions,
): NativeMenuItem[] => {
  const { notifications } = options;
  const modes = CIRCLE_NOTIFICATION_MODES.map(
    (mode): NativeMenuItem => ({
      checked: notifications.mode === mode.value,
      label: mode.title,
      onPress: () => notifications.setMode(mode.value),
      subtitle: mode.description,
    }),
  );
  return [
    muteItem(notifications),
    {
      icon: "sliders-horizontal",
      label: m.common_labels_notifications(),
      submenu: [{ inline: true, label: "", submenu: modes }, ...streamItems(options)],
    },
  ];
};
