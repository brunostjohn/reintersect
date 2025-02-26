<script lang="ts">
  import { ModeWatcher } from "mode-watcher";
  import { Footer, Header } from "$lib/components/ui";
  import "@reintersect/tailwind-config/styles.css";

  const { children } = $props();
</script>

<svelte:head>
  <title>Reintersect</title>
</svelte:head>
<ModeWatcher />

<Header />
{@render children()}
<Footer />
