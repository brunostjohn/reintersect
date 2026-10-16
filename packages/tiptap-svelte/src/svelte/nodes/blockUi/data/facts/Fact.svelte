<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import BlockUiListRow from "#svelte/nodes/blockUi/primitives/BlockUiListRow.svelte";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    label: string;
    children?: Snippet;
  }

  const { label, children }: Props = $props();

  const uid = $props.id();
</script>

{#snippet title()}
  <BlockUiLabel labelRole="meta" text={label} class={BLOCK_UI_TYPE.meta} />
{/snippet}

{#snippet value()}
  <div class={cn(BLOCK_UI_TYPE.body, "min-w-0 break-words text-foreground")}>
    {@render children?.()}
  </div>
{/snippet}

<BlockUiListRow {title} description={value} titleId="{uid}-label" dataType="uiFact" />
