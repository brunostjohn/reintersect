<script lang="ts" generics="T extends keyof SvelteHTMLElements = 'div'">
  import type { SvelteHTMLElements } from "svelte/elements";

  type Props = SvelteHTMLElements[T] & {
    as?: T;
  };

  const { as = "div" as T, children, ...rest }: Props = $props();
</script>

<svelte:element this={as} data-node-view-content {...rest} style="white-space: pre-wrap;">
  {#if children}
    {@render children()}
  {/if}
</svelte:element>
