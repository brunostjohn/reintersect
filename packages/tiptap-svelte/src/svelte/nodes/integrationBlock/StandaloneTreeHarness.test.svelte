<script lang="ts">
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import BlockUiTree from "./BlockUiTree.svelte";

  interface Props {
    tree: unknown;
    standalone: boolean;
  }

  const { tree, standalone }: Props = $props();

  setIsPhoneContext();
  setIntegrationBlockActionsAdapter({
    dispatch: () => Promise.resolve({ status: "completed" }),
    setViewerValue: () => undefined,
    reopen: () => undefined,
    searchOptions: () => Promise.resolve({ status: "completed", options: [] }),
  });
  provideIntegrationBlock({
    blockId: () => "outer",
    mode: () => ({ kind: "interactive" }),
    block: () => ({ id: "outer", revision: 1, final: false }),
    store: new IntegrationBlockStore("outer"),
  });
</script>

<Tooltip.Provider>
  <BlockUiTree {tree} {standalone} />
</Tooltip.Provider>
