<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    open?: boolean;
    openDelay?: number;
    fixed?: boolean;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
  }

  let { open = $bindable(false), openDelay, fixed, child, children }: Props = $props();
</script>

{#if openDelay !== undefined || fixed}
  <button type="button" onclick={() => (open = !open)}>
    {open ? "Close details" : "Open details"}
  </button>
{/if}

{#if child}
  {@render child({ props: {} })}
{:else}
  {@render children?.()}
{/if}
