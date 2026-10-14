<script lang="ts">
  import { getContext } from "svelte";
  import { Drawer as DrawerPrimitive } from "vaul-svelte";
  import {
    DRAWER_FOCUS_CONTEXT_KEY,
    type DrawerFocusContext,
  } from "#lib/components/ui/drawer/constants.js";
  import DrawerOverlay from "#lib/components/ui/drawer/drawer-overlay.svelte";
  import OverlayClosed from "#lib/components/ui/overlayClosed.svelte";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    portalProps,
    children,
    hideHandle = false,
    onClosed,
    onCloseAutoFocus,
    ...restProps
  }: DrawerPrimitive.ContentProps & {
    portalProps?: DrawerPrimitive.PortalProps;
    hideHandle?: boolean;
    onClosed?: () => void;
  } = $props();

  const focus = getContext<DrawerFocusContext | undefined>(DRAWER_FOCUS_CONTEXT_KEY);
  const hiddenClass = $derived(focus?.restoringKeyboard ? "invisible" : undefined);
  const handleCloseAutoFocus = (event: Event) => {
    onCloseAutoFocus?.(event);
    if (focus?.restoringEditor) event.preventDefault();
  };
</script>

<DrawerPrimitive.Portal {...portalProps}>
  <DrawerOverlay class={hiddenClass} />
  <div
    class="pointer-events-none fixed inset-0 z-50 overflow-clip [contain:paint] [&:not(:has([data-vaul-drawer]))]:hidden"
    data-drawer-layer=""
  >
    <DrawerPrimitive.Content
      bind:ref
      class={cn(
        "pointer-events-auto fixed inset-x-0 bottom-0 z-50 mt-24 flex h-auto flex-col overflow-clip rounded-t-2xl bg-background motion-reduce:!animate-none motion-reduce:!transition-none",
        className,
        hiddenClass
      )}
      onCloseAutoFocus={handleCloseAutoFocus}
      {...restProps}
    >
      {#if !hideHandle}
        <div class="mx-auto mt-4 h-2 w-[100px] rounded-full bg-muted"></div>
      {/if}
      {@render children?.()}
      {#if onClosed}
        <OverlayClosed {onClosed} />
      {/if}
    </DrawerPrimitive.Content>
  </div>
</DrawerPrimitive.Portal>

<style>
  @media (prefers-reduced-motion: reduce) {
    :global([data-vaul-drawer]),
    :global([data-vaul-overlay]) {
      /* biome-ignore lint/complexity/noImportantStyles: Override Vaul animation selectors for reduced motion. */
      animation: none !important;
      /* biome-ignore lint/complexity/noImportantStyles: Vaul writes inline transitions during nested drawer gestures. */
      transition: none !important;
    }
  }
</style>
