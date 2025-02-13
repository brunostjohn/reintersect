<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import { ModeWatcher } from "mode-watcher";

  const { children } = $props();
</script>

<svelte:head>
  <title>Reintersect</title>
</svelte:head>
<ModeWatcher />
{@render children()}
