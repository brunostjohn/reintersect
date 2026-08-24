import type { NotificationKey } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero } from "$lib/components/zero";

export const useNotificationRead = (readKey: () => NotificationKey | undefined) => {
  const notificationReadContext = useNotificationReadContext();
  const z = useZero();

  $effect(() => {
    const currentReadKey = readKey();
    notificationReadContext.setActiveReadKey(currentReadKey);

    if (currentReadKey) {
      z.mutate(mutators.notifications.markReadByReadKey({ readKey: currentReadKey }));
    }

    return () => notificationReadContext.clearActiveReadKey(currentReadKey);
  });
};
