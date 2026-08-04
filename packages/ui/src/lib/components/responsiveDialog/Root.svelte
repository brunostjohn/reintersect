<script lang="ts">
  import type { ResponsiveSurface, SurfaceSnippets } from "./surface";
  import { untrack } from "svelte";
  import { Dialog, Drawer } from "#lib/components/ui/index.js";
  import { IsPhone } from "#lib/hooks/index.js";
  import { resolveSnippet, setSurfaceContext } from "./surface";

  interface Props extends SurfaceSnippets {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    surface?: ResponsiveSurface;
    drawerShouldScaleBackground?: boolean;
    drawerFixed?: boolean;
    drawerRepositionInputs?: boolean;
    drawerDirection?: "top" | "bottom" | "left" | "right";
    drawerSnapPoints?: (string | number)[];
    drawerActiveSnapPoint?: string | number | null;
  }

  let {
    open = $bindable(false),
    onOpenChange,
    surface: forcedSurface,
    drawerShouldScaleBackground = true,
    drawerFixed,
    drawerRepositionInputs,
    drawerDirection,
    drawerSnapPoints,
    drawerActiveSnapPoint = $bindable(null),
    ...snippets
  }: Props = $props();

  const override = untrack(() => forcedSurface);
  const viewport = override ? undefined : new IsPhone();

  const surface = $derived<ResponsiveSurface>(
    override ?? (viewport?.current ? "drawer" : "dialog"),
  );

  setSurfaceContext({
    get current() {
      return surface;
    },
  });

  const body = $derived(resolveSnippet(surface, snippets));
</script>

{#if surface === "drawer"}
  <Drawer.Root
    bind:open
    bind:activeSnapPoint={drawerActiveSnapPoint}
    {onOpenChange}
    shouldScaleBackground={drawerShouldScaleBackground}
    fixed={drawerFixed}
    repositionInputs={drawerRepositionInputs}
    direction={drawerDirection}
    snapPoints={drawerSnapPoints}
  >
    {@render body?.()}
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open {onOpenChange}> {@render body?.()} </Dialog.Root>
{/if}
