<script lang="ts">
  import { useIsDesktop, useTitleOverride, useUnreadCounts } from "$lib/hooks";

  const unread = useUnreadCounts();
  const unreadCountLabel = $derived(unread.total > 99 ? "99+" : String(unread.total));

  const isDesktop = useIsDesktop();
  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unread.total > 0 && !isDesktop.current ? `(${unreadCountLabel}) ${text}` : text;

  const title = $derived.by(() => {
    const overrideTitle = titleStore.title;
    if (overrideTitle !== null) {
      return prependNotificationCount(overrideTitle);
    }

    return prependNotificationCount("Reintersect");
  });
</script>

<svelte:head> <title>{title}</title> </svelte:head>
