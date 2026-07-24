import type { NotificationKey } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { closeBrowserNotificationsByIds } from "$lib/pushNotifications";

const UNREAD_NOTIFICATION_LIMIT = 100;

interface ShouldMarkReadByReadKeyOptions {
  readKey: NotificationKey | undefined;
  unreadNotifications:
    | Array<{ readKeys: readonly string[]; isSnoozed: boolean }>
    | readonly { readKeys: readonly string[]; isSnoozed: boolean }[]
    | undefined;
}

export const shouldMarkReadByReadKey = ({
  readKey,
  unreadNotifications,
}: ShouldMarkReadByReadKeyOptions) => {
  if (!readKey) return false;
  if (!unreadNotifications?.length) return false;

  if (unreadNotifications.length >= UNREAD_NOTIFICATION_LIMIT) return true;

  return unreadNotifications.some(
    (notification) => !notification.isSnoozed && notification.readKeys.includes(readKey),
  );
};

export const useNotificationRead = (readKey: () => NotificationKey | undefined) => {
  const notificationReadContext = useNotificationReadContext();
  const z = useZero();
  const unreadQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: UNREAD_NOTIFICATION_LIMIT,
    }),
  );

  $effect(() => {
    const currentReadKey = readKey();
    notificationReadContext.setActiveReadKey(currentReadKey);

    if (
      currentReadKey &&
      shouldMarkReadByReadKey({
        readKey: currentReadKey,
        unreadNotifications: unreadQuery.current,
      })
    ) {
      z.mutate(mutators.notifications.markReadByReadKey({ readKey: currentReadKey }));
      void closeBrowserNotificationsByIds(
        unreadQuery.current
          ?.filter(
            (notification) =>
              !notification.isSnoozed && notification.readKeys.includes(currentReadKey),
          )
          .map((notification) => notification.id) ?? [],
      );
    }

    return () => notificationReadContext.clearActiveReadKey(currentReadKey);
  });
};
