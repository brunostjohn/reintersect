<script lang="ts" module>
  import { Novu, type InboxNotification } from "@novu/js";

  export type Notification = InboxNotification;
</script>

<script lang="ts">
  import { useSession } from "$lib/hooks";
  import { PUBLIC_NOVU_APPLICATION_ID } from "$env/static/public";
  import { eden } from "$lib/backendClient";
  import { createNovuQuery } from "./novuQuery.svelte";
  import NotificationGroup from "./NotificationGroup.svelte";
  import NotificationItem from "./NotificationItem.svelte";
  import NoPermission from "./NoPermission.svelte";
  import NotificationsEmptyState from "./NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "./NotificationsEmptyStateWithFilters.svelte";
  import NotificationFilters from "./NotificationFilters.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";

  const session = useSession();
  const novuHashQuery = eden.member.novu.get.createQuery();
  const novu = $derived(
    $session.data?.member?.id && $novuHashQuery.data?.hash
      ? new Novu({
          subscriber: $session.data?.member?.id!,
          subscriberHash: $novuHashQuery.data?.hash,
          applicationIdentifier: PUBLIC_NOVU_APPLICATION_ID,
        })
      : undefined
  );

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();

  const novuQuery = createNovuQuery(() => ({
    session,
    novu,
    snoozed: snoozedStore.current,
    archived: archivedStore.current,
    unread: unreadStore.current,
  }));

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
  let dismissed = $state(window.localStorage.getItem("reintersect::notifications-dismissed"));

  const dismiss = () => {
    window.localStorage.setItem("reintersect::notifications-dismissed", "true");
    dismissed = "true";
  };

  const enable = () => {
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        window.localStorage.setItem("reintersect::notifications-dismissed", "false");
        dismissed = "false";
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
</script>

{#if supportsNotifications && !notificationPermissionGranted && dismissed !== "true"}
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
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) as notification (notification.id)}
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
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) as notification (notification.id)}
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
