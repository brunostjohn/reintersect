<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import { referenceZeroContext } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import GranolaSearch from "./GranolaSearch.svelte";

  interface Props {
    editor: Editor;
    adapter: ExternalReferenceAdapter;
    initialQuery: string;
    rows?: readonly ConnectorRecordFixture[];
    complete?: boolean;
    dismiss: () => void;
    onQuery?: (args: unknown) => void;
  }

  const {
    editor,
    adapter,
    initialQuery,
    rows,
    complete = true,
    dismiss,
    onQuery,
  }: Props = $props();

  let query = $state(untrack(() => initialQuery));
  let currentRows = $state(untrack(() => rows));
  let search = $state<GranolaSearch>();

  setContext(
    ZERO_CONTEXT_KEY,
    referenceZeroContext(
      () => ({ orgId: "workspace-1", rows: currentRows, complete }),
      (args) => onQuery?.(args),
    ),
  );

  export const key = (value: string) =>
    search?.onKeyDown({ event: new KeyboardEvent("keydown", { key: value }) });
  export const updateQuery = (value: string) => {
    editor.commands.setContent({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: `/granola ${value}` }] }],
    });
    query = value;
  };
  export const deliver = (next: readonly ConnectorRecordFixture[]) => {
    currentRows = next;
  };
</script>

<GranolaSearch
  bind:this={search}
  {editor}
  {adapter}
  {query}
  {dismiss}
  range={{ from: 1, to: 10 + query.length }}
/>
