<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    delay?: number;
  }

  const { children, delay = 100 }: Props = $props();

  let visible = $state(false);

  $effect(() => {
    const timeout = setTimeout(() => {
      visible = true;
    }, delay);

    return () => clearTimeout(timeout);
  });
</script>

{#if visible}
  {@render children?.()}
{/if}
