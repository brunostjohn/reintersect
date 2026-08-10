<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Notification as ReintersectNotification } from "@reintersect/effect/schema";
  import { Result, useAtom } from "@reintersect/effect-atom-svelte";
  import { mutators, type queries } from "@reintersect/zero";
  import { app, nativeWindow, platform } from "@todesktop/client-core";
  import { Effect } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { notificationSubscriptionAtom } from "$lib/components/notifications/subscription";
  import { toAppPath } from "$lib/components/ui/notificationNavigation";
  import { useZero } from "$lib/components/zero";
  import { PushRPCClient, ReintersectClientRuntime } from "$lib/effect";
  import { useIsDesktop, useWindowFocus } from "$lib/hooks";
  import {
    closeBrowserNotificationsByIds,
    getBrowserNotificationIds,
    isEphemeralNotificationData,
    toBrowserNotificationArgs,
    usePushNotifications,
  } from "$lib/pushNotifications";
  import { useRealtimeActivity } from "$lib/realtimeActivity";

  const isDesktop = useIsDesktop();
  const focus = useWindowFocus();
  const notificationReadContext = useNotificationReadContext();
  const pushNotifications = usePushNotifications();
  const realtimeActivity = useRealtimeActivity();
  const z = useZero();

  const sendLocalNotification = (notification: ReintersectNotification) => {
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        notification: notification as unknown as QueryResultType<
          typeof queries.notifications.list
        >[number],
      },
      duration: 5000,
      classes: {
        toast: "max-w-[1px]",
      },
      position: "top-left",
      unstyled: true,
    });
  };

  const sendSystemNotification = (notification: ReintersectNotification) => {
    if (!("Notification" in window)) return;
    if (!isDesktop.current && Notification.permission !== "granted") return;

    const [title, options] = toBrowserNotificationArgs(notification);
    const browserNotification = new Notification(title, options);

    browserNotification.onclick = () => {
      browserNotification.close();
      if (!isEphemeralNotificationData(notification.data)) {
        z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
      }
      void closeBrowserNotificationsByIds([notification.id]);
      if (isDesktop.current) void app.focus({ steal: true });
      void goto(toAppPath(notification.redirectUrl, window.location.origin));
    };
  };

  const requestAttention = () => {
    if (!isDesktop.current) return;

    if (platform.os.getOSPlatform() === "darwin") {
      void app.dock.bounce("informational");
    } else {
      void nativeWindow.flashFrame({}, true);
    }
  };

  // Subscribed clients are served by the service worker: while focused the
  // worker is hushed and the live unread UI is the notification. The stream
  // only displays for fallback clients (ToDesktop, no push permission).
  const handleNotification = (notification: ReintersectNotification) => {
    z.wakeUp();

    if (pushNotifications.isSubscribed) return;

    if (focus.value && !realtimeActivity.isUserIdle) {
      if (!notificationReadContext.isReading(notification.readKeys)) {
        sendLocalNotification(notification);
      }
      return;
    }

    sendSystemNotification(notification);
    if (!focus.value) requestAttention();
  };

  const reconcilePushNotifications = async () => {
    const ids = await getBrowserNotificationIds();
    if (ids.length === 0) return;

    const { activeIds } = await ReintersectClientRuntime.runPromise(
      Effect.gen(function* () {
        const push = yield* PushRPCClient;

        return yield* push.ReconcilePushNotifications({ ids });
      }),
    );
    const active = new Set(activeIds);

    await closeBrowserNotificationsByIds(ids.filter((id) => !active.has(id)));
  };

  $effect(() => {
    if (!focus.value || isDesktop.current) return;

    void reconcilePushNotifications().catch((error) => {
      // biome-ignore lint/suspicious/noConsole: focus reconciliation is best effort and observable
      console.error("Failed to reconcile visible push notifications", error);
    });
  });

  const [events, startSubscription] = useAtom(notificationSubscriptionAtom);

  onMount(() => {
    startSubscription();

    const unsubscribe = events.subscribe((event) => {
      realtimeActivity.setNotificationStreamReady(event._tag === "Success" && event.waiting);

      const streamEvent = Result.getOrElse(event, () => undefined);
      if (streamEvent && !("kind" in streamEvent)) handleNotification(streamEvent);
    });

    return () => {
      realtimeActivity.setNotificationStreamReady(false);
      unsubscribe();
    };
  });
</script>
