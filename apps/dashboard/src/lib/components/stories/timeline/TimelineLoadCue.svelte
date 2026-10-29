<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet<[pending: boolean]>;
  }

  const { children }: Props = $props();

  let loaded = $state(false);
</script>

<input type="checkbox" bind:checked={loaded} hidden data-timeline-load-cue="">

{@render children(!loaded)}
