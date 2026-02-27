<script lang="ts">
  import { useIsDesktop } from "$lib/hooks";
  import NotificationGroup from "./NotificationGroup.svelte";
  import NotificationItem from "./NotificationItem.svelte";
  import NoPermission from "./NoPermission.svelte";
  import NotificationsEmptyState from "./NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "./NotificationsEmptyStateWithFilters.svelte";
  import NotificationFilters from "./NotificationFilters.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { PersistedState } from "runed";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();

  const notificationsQuery = useZeroQuery((ctx) =>
    queries.notifications({
      memberId: ctx.memberId,
      isRead: !unreadStore.current,
      isArchived: archivedStore.current,
    })
  );

  const notificationsGroupedByDate = $derived(
    notificationsQuery?.current
      .filter(
        (notification) =>
          (!notification.isArchived && !archivedStore.current) ||
          (notification.isArchived && archivedStore.current)
      )
      .reduce(
        (
          acc: Record<string, QueryResultType<typeof queries.notifications>[number][]>,
          notification
        ) => {
          const notificationDate = new Date(notification.createdAt);
          const today = new Date();
          // eslint-disable-next-line svelte/prefer-svelte-reactivity
          const yesterday = new Date(today);
          yesterday.setDate(yesterday.getDate() - 1);
          // eslint-disable-next-line svelte/prefer-svelte-reactivity
          const twoDaysAgo = new Date(today);
          twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
          // eslint-disable-next-line svelte/prefer-svelte-reactivity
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
        },
        {}
      )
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
          ([_date, notifications]) =>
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

{#if notificationsQuery.current}
  <div class="flex flex-col gap-6">
    <NotificationFilters
      bind:this={filtersRef}
      bind:snoozed={snoozedStore.current}
      bind:archived={archivedStore.current}
      bind:unread={unreadStore.current}
    />
    {#if notificationsGroupedByDate}
      {#each filteredEntries as [date, notifications] (date)}
        <NotificationGroup text={date}>
          {#each notifications
            .filter((notification) => !notification.isRead && ((!notification.isSnoozed && !snoozedStore.current) || (notification.isSnoozed && snoozedStore.current)))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) as notification (notification.id)}
            <NotificationItem {notification} />
          {/each}
          {#each notifications
            .filter((notification) => notification.isRead && ((!notification.isSnoozed && !snoozedStore.current) || (notification.isSnoozed && snoozedStore.current)))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) as notification (notification.id)}
            <NotificationItem {notification} />
          {/each}
        </NotificationGroup>
      {:else}
        {#if !notificationsQuery.current}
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
