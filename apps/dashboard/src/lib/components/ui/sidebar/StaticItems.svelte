<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { House } from "@reintersect/ui/icons";
  import { SettingsDialog } from "../settings";
  import { page } from "$app/state";
  import { useEdenWebSocket, useIsDesktop, useTitleOverride, useWindowFocus } from "$lib/hooks";
  import { toast } from "svelte-sonner";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { DASHBOARD_URL } from "$lib/constants";
  import { goto } from "$app/navigation";
  import { IsIdle } from "runed";
  import { desktop } from "$lib/desktopClient";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { notifications, type NotificationsResult } from "@reintersect/backend/zeroSchema";
  import { edenRaw } from "$lib/backendClient";
  import { parse } from "superjson";
  import { dev } from "$app/environment";
  import { captureException } from "@sentry/sveltekit";

  const z = useZero();

  const notificationsQuery = useZeroQuery((auth) => notifications(auth, { isRead: false }));
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

  const isDesktop = useIsDesktop();

  $effect(() => {
    if (!isDesktop.current || unreadCount === undefined) return;

    desktop.setBadgeCount(unreadCount);
  });

  const focus = useWindowFocus();

  const isIdle = new IsIdle({ timeout: 1000 });

  const sendLocalNotification = (notification: NotificationsResult[number]) => {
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

  const sendSystemNotification = (notification: NotificationsResult[number]) => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const notif = new Notification(notification.subject ?? "", {
      body: notification.body,
      icon: notification.avatar ?? undefined,
      tag: notification.id,
    });

    notif.onclick = () => {
      z.current.mutate.notifications.changeReadStatus({ id: notification.id, isRead: true });
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(notification.redirectUrl?.replace(DASHBOARD_URL, "") ?? "/");
    };
  };

  const sendDesktopNotification = async (notification: NotificationsResult[number]) => {
    await desktop.notify(notification);
  };

  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unreadCount > 0 && !isDesktop.current ? `(${unreadCount}) ${text}` : text;

  const title = $derived.by(() => {
    if (titleStore.hasTitle) {
      return prependNotificationCount(titleStore.title!);
    }

    return prependNotificationCount("Reintersect");
  });

  const items = $derived([
    {
      title: "Home",
      url: "/",
      icon: House,
      notificationCount: unreadCount ?? 0,
    },
  ]);

  const weDoneGotANotification = async (notification: NotificationsResult[number]) => {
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
        const parsedData = parse(message) as { notification: NotificationsResult[number] };
        await weDoneGotANotification(parsedData.notification);
      },
      onError: (ws, data) => {
        if (dev) console.error("Error in notifications WebSocket", data);
        captureException(new Error("Error in notifications WebSocket", { cause: data }));
      },
    })
  );
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton
            isActive={item.url === "/"
              ? page.url.pathname === "/"
              : page.url.pathname.startsWith(item.url)}
          >
            {#snippet child({ props })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              <a href={item.url} {...props}>
                <item.icon />
                <span>{item.title}</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
          {#if item.notificationCount}
            <Sidebar.MenuBadge>{item.notificationCount}</Sidebar.MenuBadge>
          {/if}
        </Sidebar.MenuItem>
      {/each}
      <SettingsDialog />
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
