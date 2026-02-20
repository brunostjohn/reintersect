<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";
  import { useTitleOverride } from "$lib/hooks";
  import { useIsDesktop } from "$lib/hooks";

  const notificationsQuery = useZeroQuery((ctx) =>
    queries.notifications({ memberId: ctx.memberId, isRead: false })
  );
  const conversationsQuery = useZeroQuery((ctx) =>
    queries.people.conversations({ fromOthers: true })
  );
  const unreadConversationMessages = $derived(
    conversationsQuery.current?.reduce((acc, { unreadCount }) => acc + (unreadCount ?? 0), 0) ?? 0
  );
  const unreadCount = $derived(
    unreadConversationMessages + (notificationsQuery.current?.length ?? 0)
  );

  const isDesktop = useIsDesktop();
  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unreadCount > 0 && !isDesktop.current ? `(${unreadCount}) ${text}` : text;

  const title = $derived.by(() => {
    if (titleStore.hasTitle) {
      return prependNotificationCount(titleStore.title!);
    }

    return prependNotificationCount("Reintersect");
  });
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>
