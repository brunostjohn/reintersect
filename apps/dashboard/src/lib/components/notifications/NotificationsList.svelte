<script lang="ts" module>
  import { Novu, type ListNotificationsResponse } from "@novu/js";

  export type Notification = ListNotificationsResponse["notifications"][number];
</script>

<script lang="ts">
  import { useSession } from "$lib/hooks";
  import { PUBLIC_NOVU_APPLICATION_ID } from "$env/static/public";
  import { eden } from "$lib/backendClient";
  import { createNovuQuery } from "./novuQuery.svelte";
  import NotificationGroup from "./NotificationGroup.svelte";
  import NotificationItem from "./NotificationItem.svelte";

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

  const novuQuery = createNovuQuery(() => ({
    session,
    novu,
  }));

  const notificationsGroupedByDate = $derived(
    $novuQuery.data?.pages
      .flatMap((page) => page.notifications)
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
</script>

{#if notificationsGroupedByDate}
  {#each Object.entries(notificationsGroupedByDate) as [date, notifications] (date)}
    <NotificationGroup text={date}>
      {#each notifications as notification (notification.id)}
        <NotificationItem {notification} />
      {/each}
    </NotificationGroup>
  {/each}
{/if}
