<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import LinearSearch from "./LinearSearch.svelte";

  interface Props {
    editor: Editor;
    adapter: ExternalReferenceAdapter;
    initialQuery: string;
    dismiss: () => void;
  }

  const { editor, adapter, initialQuery, dismiss }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let query = $state(untrack(() => initialQuery));
  let search = $state<LinearSearch>();

  export const key = (value: string, shiftKey = false) =>
    search?.onKeyDown({ event: new KeyboardEvent("keydown", { key: value, shiftKey }) });
  export const updateQuery = (value: string) => {
    editor.commands.setContent(`<p>/linear ${value}</p>`);
    query = value;
  };
  export const refresh = () => client.invalidateQueries();
</script>

<QueryClientProvider {client}>
  <LinearSearch
    bind:this={search}
    {editor}
    {adapter}
    {query}
    {dismiss}
    range={{ from: 1, to: 9 + query.length }}
  />
</QueryClientProvider>
