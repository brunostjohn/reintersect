<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { Node } from "@tiptap/pm/model";
  import { Render } from "@humanspeak/svelte-render";
  import { flowEntries } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { provideActionScope } from "#svelte/nodes/blockUi/frame/primary.ts";
  import { provideTabsKeys } from "#svelte/nodes/blockUi/interactive/tabs/tabsKeys.ts";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import { useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";

  interface Props {
    tabsKeys: ReadonlyMap<Node, string>;
    nodes: ReadonlyArray<BlockUiNode>;
    configs: ReadonlyArray<ComponentRenderConfig>;
  }

  const { tabsKeys, nodes, configs }: Props = $props();

  const slotTypeOf = useSlotTypeOf();

  const entries = $derived(flowEntries({ children: nodes, slotTypeOf }));
  const only = $derived(configs.length === 1 ? configs[0] : undefined);

  provideTabsKeys(() => tabsKeys);
  provideActionScope("root");
</script>

<div data-type="uiAudienceSlot" class="contents">
  {#if only}
    <Render of={only} />
  {:else}
    <BlockUiFlow {entries} children={configs} />
  {/if}
</div>
