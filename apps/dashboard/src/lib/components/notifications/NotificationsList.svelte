<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { getNotificationsPageQuery, NOTIFICATIONS_PAGE_SIZE, queries } from "@reintersect/zero";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { PersistedState } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import NoPermission from "$lib/components/notifications/NoPermission.svelte";
  import NotificationDateSeparatorSkeleton from "$lib/components/notifications/NotificationDateSeparatorSkeleton.svelte";
  import NotificationFilters from "$lib/components/notifications/NotificationFilters.svelte";
  import NotificationItem from "$lib/components/notifications/NotificationItem.svelte";
  import NotificationItemSkeleton from "$lib/components/notifications/NotificationItemSkeleton.svelte";
  import NotificationsEmptyState from "$lib/components/notifications/NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "$lib/components/notifications/NotificationsEmptyStateWithFilters.svelte";
  import {
    type NotificationFilterState,
    notificationMatchesFilters,
  } from "$lib/components/notifications/notificationFilters";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { usePushNotifications } from "$lib/pushNotifications";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  type NotificationRow = NonNullable<QueryResultType<typeof queries.notifications.byId>>;

  interface NotificationStartRow {
    id: string;
    createdAt: number;
  }

  const appShell = useAppShellContext();
  const auth = useAuthContext();
  const permalink = usePermalinkHash(() => "notification");

  $effect(() => {
    if (permalink.id === null) return;
    snoozedStore.current = false;
    archivedStore.current = false;
    unreadStore.current = false;
  });

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();
  let controller = $state.raw<ZeroVirtualListController<NotificationRow>>();

  const toStartRow = (notification: NotificationRow): NotificationStartRow => ({
    id: notification.id,
    createdAt: notification.createdAt,
  });

  const getRowKey = (notification: NotificationRow) => notification.id;

  const handleStatusChange = (next: NotificationFilterState) => {
    const matches = notificationMatchesFilters(next, {
      archived: archivedStore.current,
      unread: unreadStore.current,
    });
    if (matches) controller?.refresh(next.id);
    else controller?.remove([next.id]);
  };

  const pushNotifications = usePushNotifications();
  const isTabletOrBelow = new IsTabletOrBelow();
  const dismissed = new PersistedState("reintersect::notifications-dismissed", false);
  const shouldShowNotificationPrompt = $derived(
    !(pushNotifications.isDesktop || isTabletOrBelow.current) &&
      pushNotifications.capability === "supported" &&
      pushNotifications.hasCheckedPermission &&
      pushNotifications.permission === "default" &&
      !dismissed.current,
  );

  const dismiss = () => {
    dismissed.current = true;
  };

  const enable = () => {
    void pushNotifications.enable();
  };
</script>

{#if shouldShowNotificationPrompt}
  <NoPermission {dismiss} {enable} isPending={pushNotifications.operation === "enabling"} />
{/if}

<NotificationFilters
  bind:this={filtersRef}
  bind:snoozed={snoozedStore.current}
  bind:archived={archivedStore.current}
  bind:unread={unreadStore.current}
/>
<ZeroVirtualList
  bind:controller
  permalinkID={permalink.id}
  listContextParams={{ archived: archivedStore.current, unread: unreadStore.current }}
  getSingleQuery={({ id }) => ({ query: queries.notifications.byId({ id }), options: { ttl: "1m" } })}
  {toStartRow}
  getPageQuery={({ limit, start, dir }) => ({
    query: getNotificationsPageQuery({
      isArchived: archivedStore.current,
      isRead: !unreadStore.current,
      limit,
      start,
      dir,
    }),
    options: { ttl: "1m" },
  })}
  {getRowKey}
  getScrollElement={() => appShell.mainContent}
  historyKey={`notifications-${auth.memberId}`}
  pageSize={NOTIFICATIONS_PAGE_SIZE}
  itemSize={72}
>
  {#snippet children(notification, _index, previousNotification, nextNotification)}
    <NotificationItem
      {notification}
      {previousNotification}
      {nextNotification}
      onStatusChange={handleStatusChange}
    />
  {/snippet}

  {#snippet listSkeleton()}
    <div>
      <NotificationDateSeparatorSkeleton />
      {#each Array(6) as _, i (i)}
        <NotificationItemSkeleton />
      {/each}
    </div>
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}

  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">
      The linked notification is no longer available.
    </p>
  {/snippet}

  {#snippet empty()}
    {#if filtersRef?.getAnyFiltersApplied()}
      <NotificationsEmptyStateWithFilters />
    {:else}
      <NotificationsEmptyState />
    {/if}
  {/snippet}
</ZeroVirtualList>
