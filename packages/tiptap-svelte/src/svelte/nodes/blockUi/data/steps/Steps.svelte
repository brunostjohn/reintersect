<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import { m } from "@reintersect/copy/messages";
  import ListPreview from "#svelte/nodes/blockUi/data/listPreview/ListPreview.svelte";
  import BlockUiListGrid from "#svelte/nodes/blockUi/primitives/BlockUiListGrid.svelte";

  interface Props {
    items: ReadonlyArray<ComponentRenderConfig>;
  }

  const { items }: Props = $props();
</script>

<div class="notiptap min-w-0" data-type="uiSteps">
  <ListPreview {items}>
    {#snippet list({ id, rows })}
      <BlockUiListGrid kind="steps" {id} label={m.integration_blocks_data_steps_label()}>
        {@render rows()}
      </BlockUiListGrid>
    {/snippet}
  </ListPreview>
</div>
