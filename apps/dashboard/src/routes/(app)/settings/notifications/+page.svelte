<script lang="ts">
  import { PushNotifications } from "$lib/components/ui/settings/parts/user";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Notifications | Settings | Reintersect";
  });
</script>

<PushNotifications />
