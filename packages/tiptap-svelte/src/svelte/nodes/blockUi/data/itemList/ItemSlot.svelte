<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { Snippet } from "svelte";
  import type { ItemSlotName } from "./types.ts";
  import { Render } from "@humanspeak/svelte-render";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { useInsideTitleLink } from "#svelte/nodes/blockUi/primitives/BlockUiTitleLink.svelte";
  import { provideGlyphOnly } from "#svelte/nodes/blockUi/primitives/glyphOnly.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    part: ItemSlotName;
    text: string;
    inertChildren?: ReadonlyArray<ComponentRenderConfig>;
    children?: Snippet;
  }

  const { part, text, inertChildren, children }: Props = $props();

  if (untrack(() => part) === "leading") provideGlyphOnly();

  const inert = useInsideTitleLink();
</script>

{#snippet content()}
  {#if inert && inertChildren !== undefined}
    {#each inertChildren as child, index (index)}
      <Render of={child} />
    {/each}
  {:else}
    {@render children?.()}
  {/if}
{/snippet}

{#if part === "leading"}
  <span
    class="flex min-w-0 items-center justify-center text-tone-neutral"
    data-type="uiItemLeading"
  >
    {@render children?.()}
  </span>
{:else if part === "title"}
  <div class={cn(BLOCK_UI_TYPE.label, "min-w-0 text-foreground")} data-type="uiItemTitle">
    <BlockUiLabel labelRole="title" {text} as="div">{@render content()}</BlockUiLabel>
  </div>
{:else if part === "description"}
  <div class={cn(BLOCK_UI_TYPE.meta, "min-w-0")} data-type="uiItemDescription">
    <BlockUiLabel labelRole="description" {text} as="div">{@render children?.()}</BlockUiLabel>
  </div>
{:else}
  <div class={cn(BLOCK_UI_TYPE.meta, "min-w-0 tabular-nums")} data-type="uiItemTrailing">
    <BlockUiLabel labelRole="meta" {text} as="div">{@render children?.()}</BlockUiLabel>
  </div>
{/if}
