<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import { partytownSnippet } from "@qwik.dev/partytown/integration";
  // import { ModeWatcher } from "mode-watcher";

  const { children } = $props();
</script>

<svelte:head>
  {@html "<script>" + partytownSnippet() + "</script>"}
</svelte:head>

<!-- <ModeWatcher /> -->

{@render children()}
