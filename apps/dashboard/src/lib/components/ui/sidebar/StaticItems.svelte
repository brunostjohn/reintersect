<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { House } from "@reintersect/ui/icons";
  import { SettingsDialog } from "../settings";
  import { page } from "$app/state";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { reactiveQueryArgs, useIsDesktop, useTitleOverride, useWindowFocus } from "$lib/hooks";
  import { eden } from "$lib/backendClient";
  import { Novu, type Notification as NovuNotification } from "@novu/js";
  import { PUBLIC_NOVU_APPLICATION_ID, PUBLIC_NOVU_DEV_APPLICATION_ID } from "$env/static/public";
  import { toast } from "svelte-sonner";
  import GlobalNotificationDisplay from "$lib/components/notifications/GlobalNotificationDisplay.svelte";
  import { DASHBOARD_URL } from "$lib/constants";
  import { goto } from "$app/navigation";
  import type { Notification as NovuOurNotification } from "$lib/components/notifications/NotificationsList.svelte";
  import type { InfiniteNotifications } from "$lib/components/notifications/novuQuery.svelte";
  import { novuQueryKey } from "$lib/components/notifications/novuQuery.svelte";
  import { IsIdle } from "runed";
  import { dev } from "$app/environment";
  import { desktop } from "$lib/desktopClient";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

  const auth = useAuthContext();
  const novuHashQuery = eden.member.novu.get.createQuery();
  const novu = $derived(
    auth.memberId && $novuHashQuery.data?.hash
      ? new Novu({
          subscriber: auth.memberId,
          subscriberHash: $novuHashQuery.data?.hash,
          applicationIdentifier: dev ? PUBLIC_NOVU_DEV_APPLICATION_ID : PUBLIC_NOVU_APPLICATION_ID,
        })
      : undefined
  );

  const unreadCountQuery = createQuery(
    reactiveQueryArgs(() => ({
      queryKey: ["novu", "notifications", "count", "unread", auth.memberId],
      queryFn: async () => {
        const { data } = (await novu?.notifications.inboxService.count({
          filters: [
            {
              read: false,
            },
          ],
        })) ?? { data: undefined };

        return data?.[0]?.count ?? 0;
      },
    }))
  );

  const isDesktop = useIsDesktop();

  $effect(() => {
    if (!isDesktop.current || $unreadCountQuery.data === undefined) return;

    desktop.setBadgeCount($unreadCountQuery.data);
  });

  const queryClient = useQueryClient();

  const notificationReadMutation = createMutation<
    NovuOurNotification,
    Error,
    NovuOurNotification,
    {
      oldData: InfiniteNotifications | undefined;
      oldDataCount: number | undefined;
      oldDataAll: InfiniteNotifications | undefined;
    }
  >(
    reactiveQueryArgs(() => ({
      mutationFn: async ({ id }: NovuOurNotification) =>
        await novu?.notifications.inboxService.read(id)!,
      mutationKey: ["novu", "notifications", "read"],
      onMutate: async (newNotification) => {
        const oldData = queryClient.getQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: true })
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: true }),
          (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,
              pages: oldData.pages.map((page) => {
                return {
                  ...page,
                  notifications: page.notifications.map((notification) =>
                    notification.id === newNotification.id
                      ? { ...notification, isRead: true }
                      : notification
                  ),
                };
              }),
            };
          }
        );

        const oldDataAll = queryClient.getQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: false })
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: false }),
          (oldData) => {
            if (!oldData) return oldData;

            return {
              ...oldData,

              notifications: oldData.pages.map((page) => {
                return {
                  ...page,
                  notifications: page.notifications.map((notification) =>
                    notification.id === newNotification.id
                      ? { ...notification, isRead: true }
                      : notification
                  ),
                };
              }),
            };
          }
        );

        const oldDataCount = queryClient.getQueryData<number>([
          "novu",
          "notifications",
          "count",
          "unread",
          auth.memberId ?? "",
        ]);

        queryClient.setQueryData<number>(
          ["novu", "notifications", "count", "unread", auth.memberId ?? ""],
          (oldDataCount) => {
            return oldDataCount ? oldDataCount - 1 : 0;
          }
        );

        return {
          oldData,
          oldDataCount,
          oldDataAll,
        };
      },
      onSuccess: (data, notification, { oldData }) => {
        queryClient.invalidateQueries({
          queryKey: novuQueryKey(auth, { archived: false, snoozed: false, unread: true }),
        });

        queryClient.invalidateQueries({
          queryKey: novuQueryKey(auth, { archived: false, snoozed: false, unread: false }),
        });

        queryClient.invalidateQueries({
          queryKey: ["novu", "notifications", "count", "unread", auth.memberId ?? ""],
        });
      },
      onError: (error, notification, { oldData, oldDataCount, oldDataAll }) => {
        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: true }),
          oldData
        );

        queryClient.setQueryData<InfiniteNotifications>(
          novuQueryKey(auth, { archived: false, snoozed: false, unread: false }),
          oldDataAll
        );

        queryClient.setQueryData<number>(
          ["novu", "notifications", "count", "unread", auth.memberId ?? ""],
          oldDataCount
        );
      },
    }))
  );

  $effect(() => {
    if (!novu) return;

    const unlisten = novu.on("notifications.unread_count_changed", ({ result: count }) => {
      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", auth.memberId],
        count
      );

      queryClient.invalidateQueries({
        queryKey: ["novu", "notifications", "count", "unread", auth.memberId],
      });
    });

    return () => unlisten();
  });

  const focus = useWindowFocus();

  const isIdle = new IsIdle({ timeout: 1000 });

  const sendLocalNotification = (notification: NovuNotification) => {
    toast.custom(GlobalNotificationDisplay, {
      componentProps: {
        notification,
        novu,
      },
      duration: 5000,
      classes: {
        toast: "max-w-[1px]",
      },
      position: "top-left",
      unstyled: true,
    });
  };

  const sendSystemNotification = (notification: NovuNotification) => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const notif = new Notification(notification.subject ?? "", {
      body: notification.body,
      icon: notification.avatar,
      tag: notification.id,
    });

    notif.onclick = () => {
      $notificationReadMutation.mutate(notification);
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(notification.redirect?.url.replace(DASHBOARD_URL, "") ?? "/");
    };
  };

  const sendDesktopNotification = async (notification: NovuNotification) => {
    await desktop.notify(notification);
  };

  $effect(() => {
    if (!novu) return;

    const unlisten = novu.on("notifications.notification_received", ({ result: notification }) => {
      if (isDesktop.current) {
        sendDesktopNotification(notification);
        return;
      }

      if (!focus.value || isIdle.current) {
        sendSystemNotification(notification);
        return;
      }

      if (window.location.pathname !== "/") sendLocalNotification(notification);
    });

    return () => unlisten();
  });

  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    normalisedNotifCount > 0 && !isDesktop.current ? `(${normalisedNotifCount}) ${text}` : text;

  const normalisedNotifCount = $derived($unreadCountQuery.data ?? 0);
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
      notificationCount: $unreadCountQuery.data ?? 0,
    },
    // {
    //   title: "Messages",
    //   url: "/messages",
    //   icon: MessageCircle,
    //   notificationCount: 2,
    // },
  ]);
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
