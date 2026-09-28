<script lang="ts">
  import { onMount } from "svelte";
  import { useNotificationTargetPrefetch } from "./useNotificationTargetPrefetch.svelte";

  interface Props {
    redirectUrl: string | null | undefined;
    onExpire: () => void;
  }

  const { redirectUrl, onExpire }: Props = $props();

  useNotificationTargetPrefetch(() => redirectUrl);

  onMount(() => {
    const timeout = setTimeout(onExpire, 60_000);
    return () => clearTimeout(timeout);
  });
</script>
