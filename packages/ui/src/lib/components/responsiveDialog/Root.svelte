<script lang="ts">
  import type { ResponsiveSurface, ResponsiveVariant, SurfaceSnippets } from "./surface";
  import { untrack } from "svelte";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import { IsPhone } from "#lib/hooks/index.js";
  import { resolveSnippet, setSurfaceContext } from "./surface";

  interface Props extends SurfaceSnippets {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    surface?: ResponsiveSurface;
    variant?: ResponsiveVariant;
    drawerShouldScaleBackground?: boolean;
    drawerDismissible?: boolean;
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
    variant = "dialog",
    drawerShouldScaleBackground = true,
    drawerDismissible,
    drawerFixed,
    drawerRepositionInputs,
    drawerDirection,
    drawerSnapPoints,
    drawerActiveSnapPoint = $bindable(null),
    ...snippets
  }: Props = $props();

  const override = untrack(() => forcedSurface);
  const resolvedVariant = untrack(() => variant);
  const viewport = override ? undefined : new IsPhone();

  const surface = $derived<ResponsiveSurface>(
    override ?? (viewport?.current ? "drawer" : "dialog"),
  );

  setSurfaceContext({
    get current() {
      return surface;
    },
    variant: resolvedVariant,
  });

  const body = $derived(resolveSnippet(surface, snippets));
</script>

{#if surface === "drawer"}
  <Drawer.Root
    bind:open
    bind:activeSnapPoint={drawerActiveSnapPoint}
    {onOpenChange}
    shouldScaleBackground={drawerShouldScaleBackground}
    dismissible={drawerDismissible}
    fixed={drawerFixed}
    repositionInputs={drawerRepositionInputs}
    direction={drawerDirection}
    snapPoints={drawerSnapPoints}
  >
    {@render body?.()}
  </Drawer.Root>
{:else if resolvedVariant === "alert"}
  <AlertDialog.Root bind:open {onOpenChange}> {@render body?.()} </AlertDialog.Root>
{:else}
  <Dialog.Root bind:open {onOpenChange}> {@render body?.()} </Dialog.Root>
{/if}
