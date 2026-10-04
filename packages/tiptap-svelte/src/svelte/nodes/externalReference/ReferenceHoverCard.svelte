<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ReferenceHover } from "./useReferenceHover.svelte.ts";
  import * as Drawer from "@reintersect/ui/components/Drawer";
  import * as Popover from "@reintersect/ui/components/Popover";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";

  interface Props {
    hover: ReferenceHover;
    label: string;
    anchor?: HTMLElement | null;
    phoneDrawer?: boolean;
    trigger?: Snippet<[Record<string, unknown>]>;
    children: Snippet;
  }

  const { hover, label, anchor = null, phoneDrawer = false, trigger, children }: Props = $props();

  const isPhone = useHydratedIsPhone();
</script>

{#snippet body()}
  {@render children()}
{/snippet}

{#if isPhone.current && phoneDrawer}
  <Drawer.Root bind:open={() => hover.open, hover.setOpen} fixed repositionInputs={false}>
    {#if trigger}
      <Drawer.Trigger>
        {#snippet child(drawerTrigger)}
          {@render trigger(drawerTrigger.props)}
        {/snippet}
      </Drawer.Trigger>
    {/if}
    <Drawer.Content class="max-h-[85dvh] pt-2">
      <Drawer.Title class="sr-only">{label}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto overscroll-contain pb-6">
        {@render body()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else if isPhone.current}
  {@render trigger?.({})}
{:else}
  <Popover.Root bind:open={() => hover.open, hover.setOpen}>
    {#if trigger}
      <Popover.Trigger>
        {#snippet child(popoverTrigger)}
          {@render trigger({ ...popoverTrigger.props, onclick: undefined, onkeydown: undefined })}
        {/snippet}
      </Popover.Trigger>
    {/if}
    <Popover.Content
      bind:ref={hover.card}
      customAnchor={trigger ? undefined : anchor}
      class="relative before:absolute before:inset-x-0 before:h-2 data-[side=bottom]:before:-top-2 data-[side=top]:before:-bottom-2 w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={label}
      trapFocus={false}
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      onmousedown={hover.keepFocus}
      onpointerenter={hover.pointerEnter}
      onpointerleave={hover.pointerLeave}
      onfocusin={hover.focus}
      onfocusout={hover.blur}
      onkeydown={hover.keydown}
    >
      {@render body()}
    </Popover.Content>
  </Popover.Root>
{/if}
