<script lang="ts">
  import type { Snippet } from "svelte";
  import { getContext } from "svelte";

  interface Props {
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    [key: string]: unknown;
  }

  const { child, children }: Props = $props();

  const open = getContext<() => boolean>("presence-open");
</script>

{#if open()}
  {#if child}
    {@render child({ props: {} })}
  {:else}
    {@render children?.()}
  {/if}
{/if}
