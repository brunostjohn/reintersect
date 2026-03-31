<script lang="ts" generics="T extends keyof SvelteHTMLElements = 'div'">
  import type { SvelteHTMLElements } from "svelte/elements";
  import type { TiptapNodeViewContext } from "$lib/components/tiptap/types";
  import { getContext } from "svelte";
  import { TIPTAP_NODE_VIEW } from "$lib/components/tiptap/context";

  type Props = SvelteHTMLElements[T] & {
    as?: T;
    element?: HTMLElement;
  };

  let { as = "div" as T, children, element = $bindable(), ...rest }: Props = $props();

  const { onDragStart } = getContext<TiptapNodeViewContext>(TIPTAP_NODE_VIEW);
</script>

<svelte:element
  this={as}
  bind:this={element}
  data-node-view-wrapper=""
  role="none"
  style="white-space: normal;"
  {...rest}
  ondragstart={onDragStart}
>
  {#if children}
    {@render children()}
  {/if}
</svelte:element>
