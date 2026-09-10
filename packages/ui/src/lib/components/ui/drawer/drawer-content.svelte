<script lang="ts">
  import { Drawer as DrawerPrimitive } from "vaul-svelte";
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
    ...restProps
  }: DrawerPrimitive.ContentProps & {
    portalProps?: DrawerPrimitive.PortalProps;
    hideHandle?: boolean;
    onClosed?: () => void;
  } = $props();
</script>

<DrawerPrimitive.Portal {...portalProps}>
  <DrawerOverlay />
  <DrawerPrimitive.Content
    bind:ref
    class={cn(
      "fixed inset-x-0 bottom-0 z-50 mt-24 flex h-auto flex-col rounded-t-[10px] border bg-background motion-reduce:!animate-none motion-reduce:!transition-none",
      className
    )}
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
