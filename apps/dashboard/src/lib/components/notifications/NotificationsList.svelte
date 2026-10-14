<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { normalizeNotificationType } from "@reintersect/effect/schema";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { getNotificationsPageQuery, NOTIFICATIONS_PAGE_SIZE, queries } from "@reintersect/zero";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { PersistedState } from "runed";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { getDayGroupLabel, getDayKey } from "$lib/components/dateGrouping";
  import NoPermission from "$lib/components/notifications/NoPermission.svelte";
  import NotificationDateSeparatorSkeleton from "$lib/components/notifications/NotificationDateSeparatorSkeleton.svelte";
  import NotificationFilters from "$lib/components/notifications/NotificationFilters.svelte";
  import NotificationGroup from "$lib/components/notifications/NotificationGroup.svelte";
  import NotificationItem from "$lib/components/notifications/NotificationItem.svelte";
  import NotificationItemSkeleton from "$lib/components/notifications/NotificationItemSkeleton.svelte";
  import NotificationsEmptyState from "$lib/components/notifications/NotificationsEmptyState.svelte";
  import NotificationsEmptyStateWithFilters from "$lib/components/notifications/NotificationsEmptyStateWithFilters.svelte";
  import {
    groupNotificationsByDay,
    leadingDayAt,
    leadingDaysAbove,
    leadingDaysBelow,
    type NotificationDayGroup,
    type NotificationFilterState,
    notificationDayStart,
    notificationLeadsTheInbox,
    notificationMatchesFilters,
  } from "$lib/components/notifications/notificationFilters";
  import {
    useZeroQuery,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { usePushNotifications } from "$lib/pushNotifications";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";

  type NotificationRow = NonNullable<QueryResultType<typeof queries.notifications.byId>>;

  interface NotificationStartRow {
    id: string;
    createdAt: number;
  }

  const appShell = useAppShellContext();
  const auth = useAuthContext();
  const startup = useAppStartup();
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

  const leadingQuery = useZeroQuery(() =>
    queries.notifications.touchingMyWork({ isArchived: archivedStore.current }),
  );
  const leadingNotifications = $derived(leadingQuery.error ? [] : (leadingQuery.current ?? []));
  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      controller?.navigationFailed === true ||
      (controller !== undefined &&
        !controller.openingPending &&
        !controller.navigationPending &&
        (controller.total > 0 || controller.complete) &&
        !leadingQuery.stale &&
        (leadingQuery.complete || leadingQuery.error !== undefined)),
    "notifications",
  );

  const dayOf = (notification: NotificationRow) => notificationDayStart(notification.createdAt);
  const neighbourDay = (neighbour: NotificationRow | null | undefined) => {
    if (neighbour === null) return null;

    return neighbour === undefined ? undefined : dayOf(neighbour);
  };

  const leadingDays = $derived(groupNotificationsByDay(leadingNotifications, dayOf));

  const toStartRow = (notification: NotificationRow): NotificationStartRow => ({
    id: notification.id,
    createdAt: notification.createdAt,
  });

  const getRowKey = (notification: NotificationRow) => notification.id;
  const compareRows = (a: NotificationRow, b: NotificationRow) => b.createdAt - a.createdAt;

  const handleStatusChange = (next: NotificationFilterState) => {
    const belongsToList =
      notificationMatchesFilters(next, {
        archived: archivedStore.current,
        unread: unreadStore.current,
      }) && !notificationLeadsTheInbox(next);
    if (belongsToList) controller?.refresh(next.id, { allowInsert: true });
    else controller?.remove([next.id]);
  };

  const capturedTouchesWork = new Set<string>();

  $effect(() => {
    if (startup?.pending) return;
    for (const notification of leadingNotifications) {
      if (capturedTouchesWork.has(notification.id)) continue;

      capturedTouchesWork.add(notification.id);
      analytics.capture("notification_touches_work_shown", {
        notification_id: notification.id,
        notification_type: normalizeNotificationType(notification.notificationType),
      });
    }
  });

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

{#snippet leadingDayBlock(group: NotificationDayGroup<NotificationRow>, standalone: boolean)}
  <NotificationGroup text={getDayGroupLabel(getDayKey(group.day), group.day)} />
  <div class={standalone ? "mb-5 mt-3" : "mt-3"}>
    {#each group.rows as notification (notification.id)}
      <NotificationItem
        {notification}
        previousNotification={null}
        nextNotification={null}
        onStatusChange={handleStatusChange}
      />
    {/each}
  </div>
{/snippet}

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
  {compareRows}
  getScrollElement={() => appShell.mainContent}
  historyKey={`notifications-${auth.memberId}`}
  pageSize={NOTIFICATIONS_PAGE_SIZE}
  itemSize={72}
>
  {#snippet children(notification, _index, previousNotification, nextNotification)}
    {@const day = dayOf(notification)}
    {@const previousDay = neighbourDay(previousNotification)}
    {@const ownDay = leadingDayAt(leadingDays, day, previousDay)}
    {#each leadingDaysAbove(leadingDays, day, previousDay) as group (group.day)}
      {@render leadingDayBlock(group, true)}
    {/each}
    {#if ownDay !== undefined}
      {@render leadingDayBlock(ownDay, false)}
    {/if}
    <NotificationItem
      {notification}
      previousNotification={ownDay?.rows.at(-1) ?? previousNotification}
      {nextNotification}
      onStatusChange={handleStatusChange}
    />
    {#each leadingDaysBelow(leadingDays, day, neighbourDay(nextNotification)) as group (group.day)}
      {@render leadingDayBlock(group, true)}
    {/each}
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
      {m.notifications_permalink_not_found()}
    </p>
  {/snippet}

  {#snippet empty()}
    {#if leadingDays.length > 0}
      {#each leadingDays as group (group.day)}
        {@render leadingDayBlock(group, true)}
      {/each}
    {:else if filtersRef?.getAnyFiltersApplied()}
      <NotificationsEmptyStateWithFilters />
    {:else}
      <NotificationsEmptyState />
    {/if}
  {/snippet}
</ZeroVirtualList>
