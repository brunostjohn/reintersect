<script lang="ts">
  import type { SurfaceSnippets } from "./surface";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import { buttonVariants } from "#lib/components/ui/button/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import { cn } from "#lib/utils.js";
  import { resolveSnippet, useAlertSurface } from "./surface";

  interface Props extends SurfaceSnippets {
    class?: string;
    disabled?: boolean;
  }

  const { class: className, disabled, ...snippets }: Props = $props();

  const surface = useAlertSurface();

  const body = $derived(resolveSnippet(surface.current, snippets));
</script>

{#if surface.current === "drawer"}
  <Drawer.Close class={cn(buttonVariants({ variant: "outline" }), className)} {disabled}>
    {@render body?.()}
  </Drawer.Close>
{:else}
  <AlertDialog.Cancel class={className} {disabled}>{@render body?.()}</AlertDialog.Cancel>
{/if}
