<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    createContextMenuInvocation,
    getContextMenuInvocationState,
  } from "#lib/components/dropdownContextMenu/utils/contextMenuInvocation.js";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";

  interface Props {
    children?: Snippet;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    disabled?: boolean;
    shouldOpen?: (event: MouseEvent) => boolean;
    ref?: HTMLDivElement | null;
    class?: string;
  }

  let {
    children,
    child: childMaybe,
    disabled = false,
    shouldOpen,
    ref = $bindable(null),
    class: className,
  }: Props = $props();

  const contextOrDropdown = whichOne();
  const contextMenuInvocation = getContextMenuInvocationState();

  const isNonMousePointer = (event: PointerEvent) => event.pointerType !== "mouse";

  const customMenuIsOpen = (event: PointerEvent) =>
    event.currentTarget instanceof HTMLElement && event.currentTarget.dataset.state === "open";

  const captureInvocation = (event: MouseEvent) => {
    if (disabled || (shouldOpen && !shouldOpen(event))) {
      contextMenuInvocation.clear();
      return false;
    }

    contextMenuInvocation.setCurrent(createContextMenuInvocation(event));
    return true;
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (isNonMousePointer(event) && !captureInvocation(event)) {
      event.stopImmediatePropagation();
    }
  };

  const handlePointerEnd = (event: PointerEvent) => {
    if (isNonMousePointer(event) && !customMenuIsOpen(event)) {
      contextMenuInvocation.clear();
    }
  };

  const handleContextMenu = (event: MouseEvent) => {
    if (!captureInvocation(event)) {
      event.stopImmediatePropagation();
    }
  };
</script>

{#snippet child({ props }: { props: Record<string, unknown> })}
  {#if childMaybe}
    {@render childMaybe({ props })}
  {:else}
    {@const passiveProps = {
      ...props,
      tabindex: props["data-state"] === "open" ? -1 : undefined,
    }}
    <div {...passiveProps}>
      {@render children?.()}
    </div>
  {/if}
{/snippet}

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Trigger
    {disabled}
    bind:ref
    class={className}
    oncontextmenucapture={handleContextMenu}
    onpointercancelcapture={handlePointerEnd}
    onpointerdowncapture={handlePointerDown}
    onpointermovecapture={handlePointerEnd}
    onpointerupcapture={handlePointerEnd}
    {child}
  />
{/if}
