<script lang="ts">
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { getInitialNotificationPageQuery } from "$lib/components/notifications/notificationQuery";

  const _notificationsPrefetch = usePrefetch(() => ({
    queries: getInitialNotificationPageQuery(),
  }));
</script>
