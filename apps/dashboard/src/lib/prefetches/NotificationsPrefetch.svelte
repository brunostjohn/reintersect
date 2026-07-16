<script lang="ts">
  import { getInitialNotificationPageQuery } from "$lib/components/notifications/notificationQuery";
  import { usePrefetch } from "$lib/hooks";

  const _notificationsPrefetch = usePrefetch(() => ({
    queries: getInitialNotificationPageQuery(),
  }));
</script>
