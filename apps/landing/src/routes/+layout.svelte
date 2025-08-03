<script lang="ts">
  import { ModeWatcher } from "mode-watcher";
  import { Footer, Header } from "$lib/components/ui";
  import "@reintersect/tailwind-config/styles.css";

  const { children } = $props();
</script>

<!-- <ModeWatcher /> -->

<!-- <Header /> -->
{@render children()}
<!-- <Footer /> -->
