<script lang="ts">
  import type { SurfaceSnippets } from "./surface";
  import { Dialog, Drawer } from "#lib/components/ui/index.js";
  import { cn } from "#lib/utils.js";
  import { resolveSnippet, useSurface } from "./surface";

  interface Props extends SurfaceSnippets {
    class?: string;
    drawerClass?: string;
    dialogClass?: string;
    dialogHideClose?: boolean;
    drawerHideHandle?: boolean;
    dialogOnCloseAutoFocus?: (event: Event) => void;
    dialogOnOpenAutoFocus?: (event: Event) => void;
    dialogOnEscapeKeydown?: (event: KeyboardEvent) => void;
    dialogOnInteractOutside?: (event: PointerEvent) => void;
  }

  const {
    class: className,
    drawerClass,
    dialogClass,
    dialogHideClose = false,
    drawerHideHandle = false,
    dialogOnCloseAutoFocus,
    dialogOnOpenAutoFocus,
    dialogOnEscapeKeydown,
    dialogOnInteractOutside,
    ...snippets
  }: Props = $props();

  const surface = useSurface();

  const body = $derived(resolveSnippet(surface.current, snippets));
</script>

{#if surface.current === "drawer"}
  <Drawer.Content class={cn(className, drawerClass)} hideHandle={drawerHideHandle}>
    {@render body?.()}
  </Drawer.Content>
{:else}
  <Dialog.Content
    class={cn(className, dialogClass)}
    hideClose={dialogHideClose}
    onCloseAutoFocus={dialogOnCloseAutoFocus}
    onOpenAutoFocus={dialogOnOpenAutoFocus}
    onEscapeKeydown={dialogOnEscapeKeydown}
    onInteractOutside={dialogOnInteractOutside}
  >
    {@render body?.()}
  </Dialog.Content>
{/if}
