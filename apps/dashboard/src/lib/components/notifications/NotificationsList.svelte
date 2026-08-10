<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { PersistedState } from "runed";
  import NoPermission from "$lib/components/notifications/NoPermission.svelte";
  import NotificationDateSeparatorSkeleton from "$lib/components/notifications/NotificationDateSeparatorSkeleton.svelte";
  import NotificationFilters from "$lib/components/notifications/NotificationFilters.svelte";
  import NotificationItem from "$lib/components/notifications/NotificationItem.svelte";
  import NotificationItemSkeleton from "$lib/components/notifications/NotificationItemSkeleton.svelte";
  import NotificationsEmptyState from "$lib/components/notifications/NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "$lib/components/notifications/NotificationsEmptyStateWithFilters.svelte";
  import {
    getNotificationPageQuery,
    NOTIFICATIONS_INITIAL_PAGE_SIZE,
  } from "$lib/components/notifications/notificationQuery";
  import { ZeroVirtualizer } from "$lib/components/zero";
  import { usePushNotifications } from "$lib/pushNotifications";

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();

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
<ZeroVirtualizer
  listContextParams={{ archived: archivedStore.current, unread: unreadStore.current }}
  getSingleQuery={(id) => queries.notifications.byId({ id })}
  toStartRow={(notification) => notification}
  getPageQuery={(limit, start, dir) =>
    getNotificationPageQuery({
      archived: archivedStore.current,
      unread: unreadStore.current,
      limit,
      start,
      dir,
    })}
  getRowKey={(notification) => notification.id}
  scrollRef="mainContent"
  basePageSize={NOTIFICATIONS_INITIAL_PAGE_SIZE}
  itemSize={84}
>
  {#snippet children(notification, _index, previousNotification, nextNotification)}
    <NotificationItem {notification} {previousNotification} {nextNotification} />
  {/snippet}

  {#snippet loadingMoreItems()}
    <div class="flex items-center justify-center gap-2 py-4 pt-10 text-muted-foreground">
      <LoaderCircle class="size-5 animate-spin" />
    </div>
  {/snippet}

  {#snippet skeleton()}
    <div class="flex flex-col gap-4">
      <NotificationDateSeparatorSkeleton />
      {#each Array(3) as _, i (i)}
        <NotificationItemSkeleton />
      {/each}
    </div>
  {/snippet}

  {#snippet empty()}
    {#if filtersRef?.getAnyFiltersApplied()}
      <NotificationsEmptyStateWithFilters />
    {:else}
      <NotificationsEmptyState />
    {/if}
  {/snippet}
</ZeroVirtualizer>
