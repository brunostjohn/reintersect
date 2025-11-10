<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { notifications } from "@reintersect/backend/zeroSchema";
  import { useTitleOverride } from "$lib/hooks";
  import { useIsDesktop } from "$lib/hooks";

  const notificationsQuery = useZeroQuery((auth) =>
    notifications(auth, { memberId: auth.memberId, isRead: false })
  );
  const unreadCount = $derived(notificationsQuery.current?.length ?? 0);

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
