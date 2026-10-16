<script lang="ts">
  import type { FlowChildren } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import { flowEntries } from "@reintersect/tiptap/isomorphic/blockUiView";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import { useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";

  interface Props {
    flow: FlowChildren;
  }

  const { flow }: Props = $props();

  const slotTypeOf = useSlotTypeOf();

  const entries = $derived(flowEntries({ children: flow.nodes, slotTypeOf }));
</script>

<div class="flex min-w-0 flex-col" data-type="uiTab">
  <BlockUiFlow {entries} children={flow.configs} />
</div>
