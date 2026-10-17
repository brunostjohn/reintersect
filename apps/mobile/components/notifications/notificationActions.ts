import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import type { SwipeAction } from "@/components/notifications/NotificationSwipeable";
import type { Notification, NotificationActions } from "@/components/notifications/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { normalizeNotificationType } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { Archive, ArchiveRestore, BellDot, BellMinus } from "lucide-react-native";
import { useMemo } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { redirectUrlToRoute } from "@/lib/routes";
import { runMutation } from "@/lib/runMutation";
import { SYSTEM_ORANGE } from "@/lib/systemColors";

export const READ_SWIPE_COLOR = "#52525b";

const canToggleRead = ({ isArchived, isSnoozed }: Notification) => !(isArchived || isSnoozed);

const canToggleArchived = ({ isArchived, isSnoozed }: Notification) => isArchived || !isSnoozed;

export const useNotificationActions = () => {
  const router = useRouter();
  const zero = useZero();

  return useMemo(
    (): NotificationActions => ({
      open: (notification) => {
        if (!notification.isRead) {
          runMutation(
            zero.mutate(
              mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }),
            ),
            { silent: true },
          );
        }
        const route = redirectUrlToRoute(notification.redirectUrl);
        if (route === null) return;

        router.push(route);
        captureMobileEvent("notification_opened", {
          channel: "notification_center",
          notification_id: notification.id,
          notification_type: normalizeNotificationType(notification.notificationType),
        });
      },
      setArchived: (notification, isArchived) =>
        runMutation(
          zero.mutate(
            mutators.notifications.changeArchivedStatus({ id: notification.id, isArchived }),
          ),
        ),
      setRead: (notification, isRead) =>
        runMutation(
          zero.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead })),
        ),
    }),
    [router, zero],
  );
};

export const notificationMenuItems = (notification: Notification, actions: NotificationActions) => {
  const readItem: NativeContextMenuItem = {
    label: notification.isRead
      ? m.common_actions_mark_as_unread()
      : m.common_actions_mark_as_read(),
    onPress: () => actions.setRead(notification, !notification.isRead),
    icon: notification.isRead ? "bell-dot" : "bell-minus",
  };
  const archiveItem: NativeContextMenuItem = {
    label: notification.isArchived
      ? m.mobile_notifications_unarchive()
      : m.mobile_notifications_archive(),
    onPress: () => actions.setArchived(notification, !notification.isArchived),
    icon: notification.isArchived ? "archive-restore" : "archive",
  };

  return [
    ...(canToggleRead(notification) ? [readItem] : []),
    ...(canToggleArchived(notification) ? [archiveItem] : []),
  ];
};

export interface NotificationSwipeActionsOptions {
  notification: Notification;
  actions: NotificationActions;
}

export const notificationSwipeActions = ({
  notification,
  actions,
}: NotificationSwipeActionsOptions) => {
  const readAction: SwipeAction = {
    color: READ_SWIPE_COLOR,
    icon: notification.isRead ? BellDot : BellMinus,
    onTrigger: () => actions.setRead(notification, !notification.isRead),
  };
  const archiveAction: SwipeAction = {
    color: SYSTEM_ORANGE,
    icon: notification.isArchived ? ArchiveRestore : Archive,
    onTrigger: () => actions.setArchived(notification, !notification.isArchived),
  };

  return {
    leading: canToggleRead(notification) ? readAction : undefined,
    trailing: canToggleArchived(notification) ? archiveAction : undefined,
  };
};
