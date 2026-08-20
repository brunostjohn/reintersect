<script lang="ts">
  import type { SurfaceSnippets } from "./surface";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import { cn } from "#lib/utils.js";
  import { resolveSnippet, useSurface } from "./surface";

  interface Props extends SurfaceSnippets {
    class?: string;
    drawerClass?: string;
    dialogClass?: string;
    dialogHideClose?: boolean;
    drawerHideHandle?: boolean;
    onClosed?: () => void;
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
    onClosed,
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
  <Drawer.Content class={cn(className, drawerClass)} hideHandle={drawerHideHandle} {onClosed}>
    {@render body?.()}
  </Drawer.Content>
{:else if surface.variant === "alert"}
  <AlertDialog.Content
    class={cn(className, dialogClass)}
    {onClosed}
    onCloseAutoFocus={dialogOnCloseAutoFocus}
    onOpenAutoFocus={dialogOnOpenAutoFocus}
    onEscapeKeydown={dialogOnEscapeKeydown}
  >
    {@render body?.()}
  </AlertDialog.Content>
{:else}
  <Dialog.Content
    class={cn(className, dialogClass)}
    hideClose={dialogHideClose}
    {onClosed}
    onCloseAutoFocus={dialogOnCloseAutoFocus}
    onOpenAutoFocus={dialogOnOpenAutoFocus}
    onEscapeKeydown={dialogOnEscapeKeydown}
    onInteractOutside={dialogOnInteractOutside}
  >
    {@render body?.()}
  </Dialog.Content>
{/if}
