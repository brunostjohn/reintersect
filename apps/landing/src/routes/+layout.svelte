<script lang="ts">
  import "@unnamed-startup-thing/tailwind-config/styles.css";
  import { ModeWatcher } from "mode-watcher";

  const { children } = $props();
</script>

<ModeWatcher />
{@render children()}
