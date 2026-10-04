<script lang="ts">
  import type { Snippet } from "svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { getContext } from "svelte";
  import { createAttachmentKey } from "svelte/attachments";
  import { Button } from "#lib/components/ui/button/index.js";
  import { createNonPropagatingHandler } from "#lib/utils.js";
  import { dropdownOrContextMenuContextKey, triggerDropdownContextKey } from "./utils/contextKeys";

  interface ButtonChildProps extends Record<string, unknown> {
    id: string;
  }

  interface Props {
    child?: Snippet<[{ props: ButtonChildProps }]>;
    children?: Snippet;
    ref?: HTMLButtonElement | null;
    class?: string;
    id?: string;
  }

  const generatedId = $props.id();

  let {
    child: childMaybe,
    children,
    ref = $bindable(null),
    class: className,
    id = generatedId,
  }: Props = $props();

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
    get id() {
      return id;
    },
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
