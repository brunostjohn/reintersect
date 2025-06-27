<script lang="ts" generics="T extends keyof SvelteHTMLElements = 'div'">
  import { Tooltip } from "$lib/components/ui";
  import { getContext, onMount, tick } from "svelte";
  import type { SvelteHTMLElements } from "svelte/elements";

  import { TIPTAP_NODE_VIEW } from "./context";
  import type { TiptapNodeViewContext } from "./types";

  type Props = SvelteHTMLElements[T] & {
    as?: T;
    element?: HTMLElement;
  };

  let { as = "div" as T, children, element = $bindable(), ...rest }: Props = $props();

  const { onDragStart } = getContext<TiptapNodeViewContext>(TIPTAP_NODE_VIEW);

  onMount(async () => {
    await tick();
    if (element) {
      element.style.whiteSpace = "normal";
    }
  });
</script>

<Tooltip.Provider delayDuration={700}>
  <svelte:element
    this={as}
    bind:this={element}
    data-node-view-wrapper=""
    role="none"
    {...rest}
    ondragstart={onDragStart}
  >
    {#if children}
      {@render children()}
    {/if}
  </svelte:element>
</Tooltip.Provider>
