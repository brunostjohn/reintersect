<script lang="ts">
  import { useZero } from "@reintersect/zero-svelte";
  import { onMount } from "svelte";

  const zero = useZero();

  onMount(() => {
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "wakeUpZero") zero.wakeUp();
    };

    serviceWorker.addEventListener("message", onMessage);

    return () => serviceWorker.removeEventListener("message", onMessage);
  });
</script>
