<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import type { SurfaceSnippets } from "./surface";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import { buttonVariants } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils.js";
  import { resolveSnippet, useAlertSurface } from "./surface";

  interface Props extends SurfaceSnippets {
    class?: string;
    disabled?: boolean;
    onclick?: HTMLButtonAttributes["onclick"];
  }

  const { class: className, disabled, onclick, ...snippets }: Props = $props();

  const surface = useAlertSurface();

  const body = $derived(resolveSnippet(surface.current, snippets));
</script>

{#if surface.current === "drawer"}
  <button type="button" class={cn(buttonVariants(), className)} {disabled} {onclick}>
    {@render body?.()}
  </button>
{:else}
  <AlertDialog.Action class={className} {disabled} {onclick}>{@render body?.()}</AlertDialog.Action>
{/if}
