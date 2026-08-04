<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SurfaceSnippets } from "./surface";
  import { Dialog, Drawer } from "#lib/components/ui/index.js";
  import { resolveSnippet, useSurface } from "./surface";

  interface Props extends SurfaceSnippets {
    class?: string;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
  }

  const { class: className, child: childMaybe, ...snippets }: Props = $props();

  const surface = useSurface();

  const body = $derived(resolveSnippet(surface.current, snippets));
</script>

{#if surface.current === "drawer"}
  <Drawer.Trigger class={className} child={childMaybe}>
    {#if !childMaybe}
      {@render body?.()}
    {/if}
  </Drawer.Trigger>
{:else}
  <Dialog.Trigger class={className} child={childMaybe}>
    {#if !childMaybe}
      {@render body?.()}
    {/if}
  </Dialog.Trigger>
{/if}
