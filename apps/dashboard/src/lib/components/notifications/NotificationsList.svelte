<script lang="ts" module>
  import { Novu, type InboxNotification } from "@novu/js";

  export type Notification = InboxNotification;
</script>

<script lang="ts">
  import { useIsDesktop } from "$lib/hooks";
  import { PUBLIC_NOVU_APPLICATION_ID, PUBLIC_NOVU_DEV_APPLICATION_ID } from "$env/static/public";
  import { eden } from "$lib/backendClient";
  import { createNovuQuery, novuQueryKey, type InfiniteNotifications } from "./novuQuery.svelte";
  import NotificationGroup from "./NotificationGroup.svelte";
  import NotificationItem from "./NotificationItem.svelte";
  import NoPermission from "./NoPermission.svelte";
  import NotificationsEmptyState from "./NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "./NotificationsEmptyStateWithFilters.svelte";
  import NotificationFilters from "./NotificationFilters.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { PersistedState } from "runed";
  import { dev } from "$app/environment";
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

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();

  const novuQuery = createNovuQuery(() => ({
    auth,
    novu,
    snoozed: snoozedStore.current,
    archived: archivedStore.current,
    unread: unreadStore.current,
  }));

  const queryClient = useQueryClient();

  $effect(() => {
    if (!novu) return;

    const unlisten = novu.on("notifications.notification_received", ({ result: notification }) => {
      const queryKey = novuQueryKey(auth, {
        archived: false,
        snoozed: false,
        unread: false,
      });

      const unreadQueryKey = novuQueryKey(auth, {
        archived: false,
        snoozed: false,
        unread: true,
      });

      queryClient.setQueryData<InfiniteNotifications>(queryKey, (old) => {
        if (!old) return old;

        const firstPage = old.pages[0];

        // If first page is under the limit (100), add to current page
        if (firstPage && firstPage.notifications.length < 100) {
          return {
            pages: [
              {
                ...firstPage,
                notifications: [notification, ...firstPage.notifications],
              },
              ...old.pages.slice(1),
            ],
            pageParams: old.pageParams,
          };
        }

        // If first page is at limit, create a new page
        return {
          pages: [
            {
              notifications: [notification],
              hasMore: firstPage?.hasMore ?? false,
              filter: firstPage?.filter ?? {},
            },
            ...old.pages,
          ],
          pageParams: [0, ...old.pageParams],
        };
      });

      // Also update the unread notifications query
      queryClient.setQueryData<InfiniteNotifications>(unreadQueryKey, (old) => {
        if (!old) return old;

        const firstPage = old.pages[0];

        // If first page is under the limit (100), add to current page
        if (firstPage && firstPage.notifications.length < 100) {
          return {
            pages: [
              {
                ...firstPage,
                notifications: [notification, ...firstPage.notifications],
              },
              ...old.pages.slice(1),
            ],
            pageParams: old.pageParams,
          };
        }

        // If first page is at limit, create a new page
        return {
          pages: [
            {
              notifications: [notification],
              hasMore: firstPage?.hasMore ?? false,
              filter: firstPage?.filter ?? {},
            },
            ...old.pages,
          ],
          pageParams: [0, ...old.pageParams],
        };
      });

      queryClient.setQueryData<number>(
        ["novu", "notifications", "count", "unread", auth.memberId ?? ""],
        (oldDataCount) => {
          return oldDataCount ? oldDataCount + 1 : 0;
        }
      );

      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: unreadQueryKey });
    });

    return () => unlisten();
  });

  const notificationsGroupedByDate = $derived(
    $novuQuery.data?.pages
      .flatMap((page) => page.notifications)
      .filter(
        (notification) =>
          (!notification.isArchived && !archivedStore.current) ||
          (notification.isArchived && archivedStore.current)
      )
      .reduce((acc: Record<string, any[]>, notification) => {
        const notificationDate = new Date(notification.createdAt);
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const twoDaysAgo = new Date(today);
        twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
        const threeDaysAgo = new Date(today);
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

        // Reset time to compare only dates
        const notificationDateOnly = new Date(
          notificationDate.getFullYear(),
          notificationDate.getMonth(),
          notificationDate.getDate()
        );
        const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const yesterdayOnly = new Date(
          yesterday.getFullYear(),
          yesterday.getMonth(),
          yesterday.getDate()
        );
        const twoDaysAgoOnly = new Date(
          twoDaysAgo.getFullYear(),
          twoDaysAgo.getMonth(),
          twoDaysAgo.getDate()
        );
        const threeDaysAgoOnly = new Date(
          threeDaysAgo.getFullYear(),
          threeDaysAgo.getMonth(),
          threeDaysAgo.getDate()
        );

        let groupKey: string;

        if (notificationDateOnly.getTime() === todayOnly.getTime()) {
          groupKey = "Today";
        } else if (notificationDateOnly.getTime() === yesterdayOnly.getTime()) {
          groupKey = "Yesterday";
        } else if (notificationDateOnly.getTime() === twoDaysAgoOnly.getTime()) {
          groupKey = twoDaysAgo.toLocaleDateString("en-US", { weekday: "long" });
        } else if (notificationDateOnly.getTime() === threeDaysAgoOnly.getTime()) {
          groupKey = threeDaysAgo.toLocaleDateString("en-US", { weekday: "long" });
        } else {
          groupKey = notificationDate.toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
        }

        if (!acc[groupKey]) {
          acc[groupKey] = [];
        }

        acc[groupKey].push(notification);
        return acc;
      }, {})
  );

  const supportsNotifications = $derived("Notification" in window);
  let notificationPermissionGranted = $state(Notification.permission === "granted");
  const dismissed = new PersistedState("reintersect::notifications-dismissed", false);

  const dismiss = () => {
    dismissed.current = true;
  };

  const enable = () => {
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        dismissed.current = false;
        notificationPermissionGranted = true;
      }
    });
  };

  const filteredEntries = $derived(
    notificationsGroupedByDate
      ? Object.entries(notificationsGroupedByDate).filter(
          ([date, notifications]) =>
            notifications.filter(
              (notification) =>
                !notification.isRead &&
                ((!notification.isSnoozed && !snoozedStore.current) ||
                  (notification.isSnoozed && snoozedStore.current))
            ).length > 0 ||
            notifications.filter(
              (notification) =>
                notification.isRead &&
                ((!notification.isSnoozed && !snoozedStore.current) ||
                  (notification.isSnoozed && snoozedStore.current))
            ).length > 0
        )
      : []
  );

  const isDesktop = useIsDesktop();
</script>

{#if !isDesktop.current && supportsNotifications && !notificationPermissionGranted && !dismissed.current}
  <NoPermission {dismiss} {enable} />
{/if}

{#if novu}
  <div class="flex flex-col gap-6">
    <NotificationFilters
      bind:this={filtersRef}
      bind:snoozed={snoozedStore.current}
      bind:archived={archivedStore.current}
      bind:unread={unreadStore.current}
      {novu}
    />
    {#if notificationsGroupedByDate}
      {#each filteredEntries as [date, notifications] (date)}
        <NotificationGroup text={date}>
          {#each notifications
            .filter((notification) => !notification.isRead && ((!notification.isSnoozed && !snoozedStore.current) || (notification.isSnoozed && snoozedStore.current)))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) as notification (notification.id)}
            <NotificationItem
              {notification}
              {novu}
              archived={archivedStore.current}
              snoozed={snoozedStore.current}
              unread={unreadStore.current}
            />
          {/each}
          {#each notifications
            .filter((notification) => notification.isRead && ((!notification.isSnoozed && !snoozedStore.current) || (notification.isSnoozed && snoozedStore.current)))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) as notification (notification.id)}
            <NotificationItem
              {notification}
              {novu}
              archived={archivedStore.current}
              snoozed={snoozedStore.current}
              unread={unreadStore.current}
            />
          {/each}
        </NotificationGroup>
      {:else}
        {#if !$novuQuery.isLoading}
          {#if filtersRef?.getAnyFiltersApplied()}
            <NotificationsEmptyStateWithFilters />
          {:else}
            <NotificationsEmptyState />
          {/if}
          <!-- {:else}
        <NotificationsLoading />-->
        {/if}
      {/each}
    {/if}
  </div>
{/if}
