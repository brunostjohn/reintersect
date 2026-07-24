<script lang="ts">
  import type { PushNotificationsStore } from "$lib/pushNotifications/store.svelte";
  import { usePushNotifications } from "$lib/pushNotifications/context";

  interface Props {
    report: (store: PushNotificationsStore) => void;
  }

  const { report }: Props = $props();
  const store = usePushNotifications();
  const reportStore = () => report(store);
  reportStore();
</script>
