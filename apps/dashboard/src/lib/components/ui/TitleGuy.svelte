<script lang="ts">
  import { useIsDesktop, useTitleOverride, useUnreadCounts } from "$lib/hooks";

  const unread = useUnreadCounts();
  const unreadCountLabel = $derived(unread.badgeCount > 99 ? "99+" : String(unread.badgeCount));

  const isDesktop = useIsDesktop();
  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unread.badgeCount > 0 && !isDesktop.current ? `(${unreadCountLabel}) ${text}` : text;

  const title = $derived.by(() => {
    const overrideTitle = titleStore.title;
    if (overrideTitle !== null) {
      return prependNotificationCount(overrideTitle);
    }

    return prependNotificationCount("Reintersect");
  });
</script>

<svelte:head> <title>{title}</title> </svelte:head>
