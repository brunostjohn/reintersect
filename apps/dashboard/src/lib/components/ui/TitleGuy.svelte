<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { useIsDesktop, useTitleOverride, useUnreadCounts } from "$lib/hooks";

  const unread = useUnreadCounts();
  const unreadCountLabel = $derived(unread.badgeCount > 99 ? "99+" : String(unread.badgeCount));

  const isDesktop = useIsDesktop();
  const titleStore = useTitleOverride();

  const prependNotificationCount = (text: string) =>
    unread.badgeCount > 0 && !isDesktop.current
      ? m.sidebar_chrome_document_title_with_unread({ countLabel: unreadCountLabel, title: text })
      : text;

  const title = $derived.by(() => {
    const overrideTitle = titleStore.title;
    if (overrideTitle !== null) {
      return prependNotificationCount(overrideTitle);
    }

    return prependNotificationCount(m.sidebar_chrome_brand_name());
  });
</script>

<svelte:head> <title>{title}</title> </svelte:head>
