<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    open?: boolean;
    ref?: HTMLElement | null;
    children?: Snippet;
    [key: string]: unknown;
  }

  let { open = $bindable(), ref = $bindable(null), children, ...rest }: Props = $props();
</script>

{#if open === undefined}
  <div bind:this={ref} {...rest}>{@render children?.()}</div>
{:else if open}
  {@render children?.()}
{/if}
