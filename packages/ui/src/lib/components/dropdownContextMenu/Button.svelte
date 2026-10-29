<script lang="ts">
  import type { Snippet } from "svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { getContext } from "svelte";
  import { createAttachmentKey } from "svelte/attachments";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { createNonPropagatingHandler } from "#lib/utils.js";
  import { useMenuOpenState } from "./actionSheet";
  import { dropdownOrContextMenuContextKey, triggerDropdownContextKey } from "./utils/contextKeys";

  interface ButtonChildProps extends Record<string, unknown> {
    id: string;
    "aria-haspopup": "menu";
    "aria-expanded": "true" | "false";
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
  const menuOpen = useMenuOpenState();

  if (!ctx) {
    console.error(
      "DropdownContextMenu.Button must be used inside a DropdownContextMenu.Root component. Please wrap your button in <DropdownContextMenu.Root>.",
    );
  }

  const contextOrDropdown = whichOne();

  const propsThing = {
    get id() {
      return id;
    },
    "aria-haspopup": "menu" as const,
    get "aria-expanded"() {
      return menuOpen?.dropdownOpen ? ("true" as const) : ("false" as const);
    },
    onclick: createNonPropagatingHandler((event: MouseEvent) => {
      if (ctx && event.currentTarget instanceof HTMLButtonElement) {
        ctx.triggerElement = event.currentTarget;
      }
      triggerDropdown?.();
    }),
    [createAttachmentKey()]: (node: HTMLButtonElement) => {
      if (!ctx) {
        throw new Error(
          "DropdownContextMenu.Button must be used inside a DropdownContextMenu.Root component. Please wrap your button in <DropdownContextMenu.Root>.",
        );
      }
      if (!ctx.triggerElement?.isConnected) ctx.triggerElement = node;
    },
  };
</script>

{#if contextOrDropdown === "contextMenu"}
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
{/if}
