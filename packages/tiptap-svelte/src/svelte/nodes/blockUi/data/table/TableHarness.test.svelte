<script lang="ts">
  import type { TableAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { untrack } from "svelte";
  import { provideContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import Table from "./Table.svelte";

  interface Props {
    attrs: TableAttrs;
    mode?: "interactive" | "static";
  }

  const { attrs, mode }: Props = $props();

  const initialMode = untrack(() => mode);

  provideContentHydration();

  if (initialMode !== undefined) {
    setIntegrationBlockActionsAdapter({
      dispatch: () => Promise.resolve({ status: "completed" }),
      setViewerValue: () => undefined,
      reopen: () => undefined,
      searchOptions: () => Promise.resolve({ status: "completed", options: [] }),
    });
    provideIntegrationBlock({
      blockId: () => "block_1",
      mode: () => ({ kind: initialMode }),
      block: () => ({ id: "block_1", revision: 1, final: false }),
      store: new IntegrationBlockStore("block_1"),
    });
  }
</script>

<Table {attrs} />
