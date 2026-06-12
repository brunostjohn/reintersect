<script lang="ts" module>
  import type { Notification as NotificationType } from "@reintersect/effect/schema";
  import { Effect, Stream } from "effect";
  import { NotificationsRPCClient } from "$lib/effect/rpc";

  const notificationSubscriptionAtom = NotificationsRPCClient.runtime.fn(() =>
    Effect.gen(function* () {
      const client = yield* NotificationsRPCClient;

      return client("ListenNotifications", void 0);
    }).pipe(
      Effect.map((stream) =>
        stream.pipe(
          // Cap event accumulation at 100 to prevent memory growth in long sessions
          Stream.scan([] as NotificationType[], (acc, event) => {
            const updated = [...acc, event];
            return updated.length > 100 ? updated.slice(-100) : updated;
          }),
        ),
      ),
      Stream.unwrap,
    ),
  );
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Result, useAtom } from "@reintersect/effect-atom-svelte";
  import { mutators, type queries } from "@reintersect/zero";
  import { app, nativeWindow, platform } from "@todesktop/client-core";
  import { IsIdle } from "runed";
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { useZero } from "$lib/components/zero";
  import { useIsDesktop, useUnreadCounts, useWindowFocus } from "$lib/hooks";

  const isDesktop = useIsDesktop();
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

  // redirectUrl is built from the backend's app URL, which can diverge from the
  // origin we're running on (dev, preview) — resolve it down to an SPA path.
  const toAppPath = (url: string | null | undefined) => {
    if (!url) return "/";
    try {
      const parsed = new URL(url, window.location.origin);
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return "/";
    }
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
      goto(toAppPath(notification.redirectUrl));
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

    if (window.location.pathname !== "/") sendLocalNotification(notification);
  };

  const [events, startSubscription] = useAtom(notificationSubscriptionAtom);

  onMount(() => {
    startSubscription();

    const off = events.subscribe((event) => {
      const [res] = Result.getOrElse(event, () => null) ?? [];
      if (!res) return;

      weDoneGotANotification(res as NotificationType);

      return event;
    });

    return () => {
      off();
    };
  });
</script>
