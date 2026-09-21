<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    [key: string]: unknown;
  }

  const { child, children }: Props = $props();
</script>

{#if child}
  {@render child({ props: {} })}
{:else}
  {@render children?.()}
{/if}
