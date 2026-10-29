<script lang="ts">
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";

  interface Props {
    delayMs: number;
    children: Snippet<[written: boolean]>;
  }

  const { delayMs, children }: Props = $props();

  let written = $state(false);

  onMount(() => {
    const timer = setTimeout(() => {
      written = true;
    }, delayMs);

    return () => clearTimeout(timer);
  });
</script>

{@render children(written)}
