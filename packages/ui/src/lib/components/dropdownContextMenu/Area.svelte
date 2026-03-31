<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu } from "$lib/components/ui";

  interface Props {
    children?: Snippet;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    disabled?: boolean;
    ref?: HTMLDivElement | null;
    class?: string;
  }

  let {
    children,
    child: childMaybe,
    disabled = false,
    ref = $bindable(null),
    class: className,
  }: Props = $props();

  const contextOrDropdown = whichOne();
</script>

{#snippet child({ props }: { props: Record<string, unknown> })}
  {#if childMaybe}
    {@render childMaybe({ props })}
  {:else}
    {@render children?.()}
  {/if}
{/snippet}

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Trigger {disabled} bind:ref class={className} child={childMaybe ? child : undefined}>
    {#if !childMaybe}
      {@render children?.()}
    {/if}
  </ContextMenu.Trigger>
{/if}
