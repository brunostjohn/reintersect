<script lang="ts">
  import { useIsDesktop } from "$lib/hooks";
  import { desktop } from "$lib/desktopClient";
  import { toast } from "svelte-sonner";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import type { QueryResultType } from "@rocicorp/zero";
  import { IsIdle } from "runed";
  import { useWindowFocus } from "$lib/hooks";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { mutators, queries } from "@reintersect/backend/zeroSchema";
  import { DASHBOARD_URL } from "$lib/constants";
  import { goto } from "$app/navigation";
  import { useEdenWebSocket } from "$lib/hooks";
  import { edenRaw } from "$lib/backendClient";
  import { parse } from "superjson";
  import { dev } from "$app/environment";
  import { captureException } from "@sentry/sveltekit";

  const notificationsQuery = useZeroQuery((ctx) =>
    queries.notifications({ memberId: ctx.memberId, isRead: false })
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

  const isDesktop = useIsDesktop();

  $effect(() => {
    if (!isDesktop.current || unreadCount === undefined) return;

    desktop.setBadgeCount(unreadCount);
  });

  const focus = useWindowFocus();
  const z = useZero();
  const isIdle = new IsIdle({ timeout: 1000 });

  const sendLocalNotification = (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        notification,
      },
      duration: 5000,
      classes: {
        toast: "max-w-[1px]",
      },
      position: "top-left",
      unstyled: true,
    });
  };

  const sendSystemNotification = (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const notif = new Notification(notification.subject ?? "", {
      body: notification.body,
      icon: notification.avatar ?? undefined,
      tag: notification.id,
    });

    notif.onclick = () => {
      z.mutate(mutators.notifications.changeReadStatus({ id: notification.id, isRead: true }));
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(notification.redirectUrl?.replace(DASHBOARD_URL, "") ?? "/");
    };
  };

  const sendDesktopNotification = async (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    await desktop.notify(notification);
  };

  const weDoneGotANotification = async (
    notification: QueryResultType<typeof queries.notifications>[number]
  ) => {
    if (isDesktop.current) {
      await sendDesktopNotification(notification);
      return;
    }

    if (!focus.value || isIdle.current) {
      sendSystemNotification(notification);
      return;
    }

    if (window.location.pathname !== "/") sendLocalNotification(notification);
  };

  const _socket = useEdenWebSocket(
    () => edenRaw.notifications.listen.subscribe,
    () => ({
      onMessage: async (_, { data }) => {
        const { message } = data as { message: string };
        if (!(typeof message === "string")) return;
        const parsedData = parse(message) as {
          notification: QueryResultType<typeof queries.notifications>[number];
        };
        await weDoneGotANotification(parsedData.notification);
      },
      onError: (_ws, data) => {
        if (dev) console.error("Error in notifications WebSocket", data);
        captureException(new Error("Error in notifications WebSocket", { cause: data }));
      },
    })
  );
</script>
