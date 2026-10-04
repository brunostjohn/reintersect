<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    delay?: number;
  }

  const { children, delay = 800 }: Props = $props();

  let visible = $state(false);

  $effect(() => {
    if (delay === 0) return;

    const timeout = setTimeout(() => {
      visible = true;
    }, delay);

    return () => clearTimeout(timeout);
  });
</script>

{#if delay === 0 || visible}
  {@render children?.()}
{/if}
