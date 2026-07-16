<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { PersistedState } from "runed";
  import { useAuthContext } from "$lib/components";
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
  import { useIsDesktop } from "$lib/hooks";

  const snoozedStore = useQueryState("snoozed", parseAsBoolean.withDefault(false));
  const archivedStore = useQueryState("archived", parseAsBoolean.withDefault(false));
  const unreadStore = useQueryState("unread", parseAsBoolean.withDefault(false));

  let filtersRef = $state<NotificationFilters>();

  const ctx = useAuthContext();

  let notificationPermission = $state<NotificationPermission | undefined>(
    globalThis.Notification?.permission,
  );
  const dismissed = new PersistedState("reintersect::notifications-dismissed", false);

  const dismiss = () => {
    dismissed.current = true;
  };

  const enable = () => {
    void globalThis.Notification?.requestPermission().then((permission) => {
      if (!permission) return;

      notificationPermission = permission;

      if (permission === "granted") {
        dismissed.current = false;
        return;
      }

      dismissed.current = true;
    });
  };

  const isDesktop = useIsDesktop();
  const isTabletOrBelow = new IsTabletOrBelow();
  const shouldShowNotificationPrompt = $derived(
    !(isDesktop.current || isTabletOrBelow.current) &&
      notificationPermission === "default" &&
      !dismissed.current,
  );
</script>

{#if shouldShowNotificationPrompt}
  <NoPermission {dismiss} {enable} />
{/if}

<NotificationFilters
  bind:this={filtersRef}
  bind:snoozed={snoozedStore.current}
  bind:archived={archivedStore.current}
  bind:unread={unreadStore.current}
/>
<ZeroVirtualizer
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
