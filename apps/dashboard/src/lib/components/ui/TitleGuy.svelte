<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useIsDesktop, useTitleOverride } from "$lib/hooks";

  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: 100,
    }),
  );
  const conversationsQuery = useZeroQuery((ctx) =>
    queries.people.conversations({ fromOthers: true }),
  );
  const unreadConversationMessages = $derived(
    conversationsQuery.current?.reduce((acc, { unreadCount }) => acc + (unreadCount ?? 0), 0) ?? 0,
  );
  const unreadNotificationsCount = $derived(notificationsQuery.current?.length ?? 0);
  const unreadCount = $derived(unreadConversationMessages + unreadNotificationsCount);
  const unreadCountLabel = $derived(unreadNotificationsCount >= 100 ? "99+" : String(unreadCount));

  const isDesktop = useIsDesktop();
  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unreadCount > 0 && !isDesktop.current ? `(${unreadCountLabel}) ${text}` : text;

  const title = $derived.by(() => {
    if (titleStore.hasTitle) {
      return prependNotificationCount(titleStore.title!);
    }

    return prependNotificationCount("Reintersect");
  });
</script>

<svelte:head> <title>{title}</title> </svelte:head>
