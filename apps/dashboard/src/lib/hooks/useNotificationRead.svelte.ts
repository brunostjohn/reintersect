import type { NotificationKey } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero, useZeroMutation } from "$lib/components/zero";

export const useNotificationRead = (readKey: () => NotificationKey | undefined) => {
  const notificationReadContext = useNotificationReadContext();
  const z = useZero();
  let requested = $state<NotificationKey>();
  let retried = $state<NotificationKey>();
  const markRead = useZeroMutation(() => ({
    mutator: mutators.notifications.markReadByReadKey,
    onError: ({ phase }, { readKey: failedReadKey }) => {
      const currentRequested = requested;
      if (phase !== "client" || currentRequested === undefined) return;
      if (currentRequested !== failedReadKey || retried === currentRequested) return;

      retried = currentRequested;
      requested = undefined;
    },
  }));

  $effect(() => {
    const currentReadKey = readKey();
    notificationReadContext.setActiveReadKey(currentReadKey);

    return () => notificationReadContext.clearActiveReadKey(currentReadKey);
  });

  $effect(() => {
    const currentReadKey = readKey();
    if (currentReadKey === undefined) {
      requested = undefined;
      retried = undefined;
      return;
    }
    if (!z.connected || requested === currentReadKey) return;

    if (retried !== undefined && retried !== currentReadKey) retried = undefined;

    requested = currentReadKey;
    void markRead.mutate({ readKey: currentReadKey });
  });
};
