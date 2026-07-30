<script lang="ts">
  import type { Snippet } from "svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { getContext } from "svelte";
  import { createAttachmentKey } from "svelte/attachments";
  import { Button } from "#lib/components/ui/index.js";
  import { createNonPropagatingHandler } from "#lib/utils.js";
  import { dropdownOrContextMenuContextKey, triggerDropdownContextKey } from "./utils/contextKeys";

  interface Props {
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    ref?: HTMLButtonElement | null;
    class?: string;
  }

  let { child: childMaybe, children, ref = $bindable(null), class: className }: Props = $props();

  const ctx = getContext<{ triggerElement: HTMLButtonElement | null }>(
    dropdownOrContextMenuContextKey,
  );

  const triggerDropdown = getContext<() => void | undefined>(triggerDropdownContextKey);

  if (!ctx) {
    console.error(
      "DropdownContextMenu.Button must be used inside a DropdownContextMenu.Root component. Please wrap your button in <DropdownContextMenu.Root> and <DropdownContextMenu.Area>.",
    );
  }

  const propsThing = {
    onclick: createNonPropagatingHandler(() => {
      triggerDropdown?.();
    }),
    [createAttachmentKey()]: (node: HTMLButtonElement) => {
      if (!ctx) {
        throw new Error(
          "DropdownContextMenu.Button must be used inside a DropdownContextMenu.Root component. Please wrap your button in <DropdownContextMenu.Root> and <DropdownContextMenu.Area>.",
        );
      }
      ctx.triggerElement = node;
    },
    ["data-dropdown-button"]: true,
  };
</script>

{#if childMaybe}
  {@render childMaybe({ props: propsThing })}
{:else}
  <Button
    size={children ? undefined : "icon"}
    variant={children ? undefined : "outline"}
    bind:ref
    class={className}
    {...propsThing}
  >
    {#if children}
      {@render children?.()}
    {:else}
      <Ellipsis />
    {/if}
  </Button>
{/if}
