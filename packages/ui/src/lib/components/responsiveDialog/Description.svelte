<script lang="ts">
  import type { SurfaceSnippets } from "./surface";
  import { Dialog, Drawer } from "#lib/components/ui/index.js";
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
{:else}
  <Dialog.Description class={cn(className, dialogClass)}>{@render body?.()}</Dialog.Description>
{/if}
