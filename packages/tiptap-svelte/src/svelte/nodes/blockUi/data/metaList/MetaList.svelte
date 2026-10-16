<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import { Render } from "@humanspeak/svelte-render";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiListGrid from "#svelte/nodes/blockUi/primitives/BlockUiListGrid.svelte";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    items: ReadonlyArray<ComponentRenderConfig>;
  }

  const { items }: Props = $props();
</script>

<div class={cn("notiptap min-w-0", BLOCK_UI_TYPE.meta)} data-type="uiMetaList">
  <BlockUiListGrid kind="meta">
    {#each items as item, index (index)}
      <Render of={item} />
    {/each}
  </BlockUiListGrid>
</div>
