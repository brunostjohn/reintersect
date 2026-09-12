<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { type NotificationDelivery, normalizeNotificationType } from "@reintersect/effect/schema";
  import { Result, useAtom } from "@reintersect/effect-atom-svelte";
  import { mutators, type queries } from "@reintersect/zero";
  import { app, nativeWindow, platform } from "@todesktop/client-core";
  import { Effect } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { notificationSubscriptionAtom } from "$lib/components/notifications/subscription";
  import { toNotificationOpenPath } from "$lib/components/ui/notificationNavigation";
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

  const sendLocalNotification = (delivery: NotificationDelivery) => {
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        organizationId: delivery.organizationId,
        notification: delivery as unknown as QueryResultType<
          typeof queries.notifications.list
        >[number],
      },
      duration: 5000,
      classes: {
        toast:
          "w-full group-[.toaster]:border-transparent group-[.toaster]:bg-transparent group-[.toaster]:shadow-none",
      },
      position: "top-center",
      unstyled: true,
    });
    analytics.capture("notification_toast_presented", {
      notification_id: delivery.id,
      notification_type: normalizeNotificationType(delivery.notificationType),
      push_subscribed: pushNotifications.isSubscribed,
    });
  };

  const sendSystemNotification = (delivery: NotificationDelivery) => {
    if (!("Notification" in window)) return;
    if (!isDesktop.current && Notification.permission !== "granted") return;

    const [title, options] = toBrowserNotificationArgs(delivery);
    const browserNotification = new Notification(title, options);

    browserNotification.onclick = () => {
      browserNotification.close();
      if (!isEphemeralNotificationData(delivery.data)) {
        z.tryMutate(mutators.notifications.changeReadStatus({ id: delivery.id, isRead: true }));
      }
      void closeBrowserNotificationsByIds([delivery.id]);
      if (isDesktop.current) void app.focus({ steal: true });
      void goto(
        toNotificationOpenPath({
          notificationId: delivery.id,
          notificationType: delivery.notificationType,
          channel: isDesktop.current ? "desktop" : "browser",
          organizationId: delivery.organizationId,
          origin: window.location.origin,
          redirectUrl: delivery.redirectUrl,
        }),
      );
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

  const handleNotification = (delivery: NotificationDelivery) => {
    z.wakeUp();

    if (focus.value) {
      if (!notificationReadContext.isReading(delivery.readKeys)) {
        sendLocalNotification(delivery);
      }
      return;
    }

    if (pushNotifications.isSubscribed) return;

    sendSystemNotification(delivery);
    requestAttention();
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
