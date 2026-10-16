<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import { flowEntries } from "@reintersect/tiptap/isomorphic/blockUiView";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import { useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import { BLOCK_UI_FLOW_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    nodes: ReadonlyArray<BlockUiNode>;
    configs: ReadonlyArray<ComponentRenderConfig>;
  }

  const { nodes, configs }: Props = $props();

  const slotTypeOf = useSlotTypeOf();

  const entries = $derived(flowEntries({ children: nodes, slotTypeOf }));
</script>

<div data-type="uiColumn" class={BLOCK_UI_FLOW_CLASS}>
  <BlockUiFlow {entries} children={configs} />
</div>
