<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    delayMs?: number;
  }

  const { children, delayMs = 800 }: Props = $props();

  let visible = $state(false);

  $effect(() => {
    const timeout = setTimeout(() => {
      visible = true;
    }, delayMs);

    return () => clearTimeout(timeout);
  });
</script>

{#if visible}
  {@render children?.()}
{/if}
