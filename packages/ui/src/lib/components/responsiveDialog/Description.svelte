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
  }

  const { class: className, drawerClass, dialogClass, ...snippets }: Props = $props();

  const surface = useSurface();

  const body = $derived(resolveSnippet(surface.current, snippets));
</script>

{#if surface.current === "drawer"}
  <Drawer.Description class={cn(className, drawerClass)}>{@render body?.()}</Drawer.Description>
{:else if surface.variant === "alert"}
  <AlertDialog.Description class={cn(className, dialogClass)}>
    {@render body?.()}
  </AlertDialog.Description>
{:else}
  <Dialog.Description class={cn(className, dialogClass)}>{@render body?.()}</Dialog.Description>
{/if}
