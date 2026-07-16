<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Notification as NotificationType } from "@reintersect/effect/schema";
  import { Result, useAtom } from "@reintersect/effect-atom-svelte";
  import { mutators, type queries } from "@reintersect/zero";
  import { app, nativeWindow, platform } from "@todesktop/client-core";
  import { IsIdle } from "runed";
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { useNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { notificationSubscriptionAtom } from "$lib/components/notifications/subscription";
  import { useZero } from "$lib/components/zero";
  import { useIsDesktop, useUnreadCounts, useWindowFocus } from "$lib/hooks";
  import { toAppPath } from "./notificationNavigation";

  const isDesktop = useIsDesktop();
  const notificationReadContext = useNotificationReadContext();
  const unread = useUnreadCounts();

  $effect(() => {
    if (!isDesktop.current) return;

    void app.setBadgeCount(unread.total);
  });

  onDestroy(() => {
    if (isDesktop.current) void app.setBadgeCount(0);
  });

  const focus = useWindowFocus();
  const z = useZero();
  const isIdle = new IsIdle({ timeout: 60_000 });

  const sendLocalNotification = (notification: NotificationType) => {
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

  const sendSystemNotification = (notification: NotificationType) => {
    if (!("Notification" in window)) return;
    // ToDesktop delivers HTML5 notifications natively without a permission grant,
    // and the permission prompt is never shown on desktop (see NotificationsList).
    if (!isDesktop.current && Notification.permission !== "granted") return;

    const notif = new Notification(notification.subject ?? "", {
      body: notification.body,
      icon: notification.avatar ?? undefined,
      tag: notification.id,
    });

    notif.onclick = () => {
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
      // Raise the window first — otherwise the navigation happens invisibly
      // behind whatever app the user is currently in.
      if (isDesktop.current) void app.focus({ steal: true });
      goto(toAppPath(notification.redirectUrl, window.location.origin));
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

  const weDoneGotANotification = (notification: NotificationType) => {
    if (!focus.value || isIdle.current) {
      sendSystemNotification(notification);
      if (!focus.value) requestAttention();
      return;
    }

    if (
      window.location.pathname !== "/" &&
      !notificationReadContext.isReading(notification.readKeys)
    ) {
      sendLocalNotification(notification);
    }
  };

  const [events, startSubscription] = useAtom(notificationSubscriptionAtom);

  onMount(() => {
    startSubscription();

    return events.subscribe((event) => {
      const notification = Result.getOrElse(event, () => undefined);
      if (notification) weDoneGotANotification(notification);
    });
  });
</script>
