<script lang="ts">
  import { app } from "@todesktop/client-core";
  import FallbackNotificationStream from "$lib/components/ui/FallbackNotificationStream.svelte";
  import { useIsDesktop, useUnreadCounts } from "$lib/hooks";
  import { setBadge } from "$lib/pwa/badge";

  const isDesktop = useIsDesktop();
  const unread = useUnreadCounts();

  $effect(() => {
    if (!unread.complete) return;

    if (isDesktop.current) {
      void app.setBadgeCount(unread.badgeCount);
      return;
    }

    void setBadge(unread.badgeCount);
  });
</script>

<FallbackNotificationStream />
