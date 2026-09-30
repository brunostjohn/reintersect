import type { NotificationKey } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
import { useZero, useZeroMutation } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

interface NotificationReadRequest {
  readKey: NotificationKey;
  revision: number;
}

const isSameRequest = (left: NotificationReadRequest | undefined, right: NotificationReadRequest) =>
  left?.readKey === right.readKey && left.revision === right.revision;

export const useNotificationRead = (readKey: () => NotificationKey | undefined) => {
  const notificationReadContext = useNotificationReadContext();
  const z = useZero();
  const startup = useAppStartup();
  let requested = $state.raw<NotificationReadRequest>();
  let retried = $state.raw<NotificationReadRequest>();

  const recover = (request: NotificationReadRequest) => {
    const current = {
      readKey: readKey(),
      revision: notificationReadContext.readRevision,
    };
    if (
      !z.connected ||
      current.readKey !== request.readKey ||
      current.revision !== request.revision ||
      requested !== request ||
      isSameRequest(retried, request)
    ) {
      return;
    }

    retried = request;
    requested = undefined;
  };

  const markRead = useZeroMutation(() => {
    const request = requested;

    return {
      mutator: mutators.notifications.markReadByReadKey,
      onError: ({ phase }, { readKey: failedReadKey }) => {
        if (phase !== "client" || request === undefined || failedReadKey !== request.readKey)
          return;
        recover(request);
      },
      onServerFailure: (_, { readKey: failedReadKey }) => {
        if (request === undefined || failedReadKey !== request.readKey) return;
        recover(request);
      },
    };
  });

  $effect(() => {
    const currentReadKey = startup?.pending ? undefined : readKey();
    notificationReadContext.setActiveReadKey(currentReadKey);

    return () => notificationReadContext.clearActiveReadKey(currentReadKey);
  });

  $effect(() => {
    const currentReadKey = startup?.pending ? undefined : readKey();
    if (currentReadKey === undefined) {
      requested = undefined;
      retried = undefined;
      return;
    }
    if (!z.connected) {
      requested = undefined;
      retried = undefined;
      return;
    }
    const currentRequest = {
      readKey: currentReadKey,
      revision: notificationReadContext.readRevision,
    };
    if (isSameRequest(requested, currentRequest)) return;

    if (retried !== undefined && !isSameRequest(retried, currentRequest)) retried = undefined;

    requested = currentRequest;
    void markRead.mutate({ readKey: currentReadKey });
  });
};
