<script lang="ts">
  import SidebarSwap from "./SidebarSwap.svelte";
  import SidebarSwapProbe from "./SidebarSwapProbe.test.svelte";

  interface Props {
    inSettings?: boolean;
    docked?: boolean;
    instant?: boolean;
    reducedMotion?: boolean;
    armed?: boolean;
    appUrl?: URL;
  }

  const {
    inSettings = false,
    docked = true,
    instant,
    reducedMotion = false,
    armed = false,
    appUrl,
  }: Props = $props();
</script>

<button type="button">Page</button>

<SidebarSwap {inSettings} {docked} {appUrl} {instant} {reducedMotion}>
  {#snippet app()}
    <nav aria-label="App">
      <button type="button">Home</button>
      <button type="button" data-active="true">Product</button>
    </nav>
    <SidebarSwapProbe {armed} />
  {/snippet}
  {#snippet settings()}
    <nav aria-label="Settings">
      <button type="button">Back to app</button>
      <button type="button" data-active="true">Profile</button>
    </nav>
  {/snippet}
</SidebarSwap>
