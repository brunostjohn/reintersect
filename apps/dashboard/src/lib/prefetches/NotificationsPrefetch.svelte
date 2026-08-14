<script lang="ts">
  import { getInitialNotificationsPageQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  const _notificationsPrefetch = usePrefetch(() => ({
    queries: getInitialNotificationsPageQuery(),
  }));
</script>
