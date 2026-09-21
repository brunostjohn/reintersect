<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import SlashSuggestion from "./SlashSuggestion.svelte";

  interface Props {
    editor: Editor;
    adapter: ExternalReferenceAdapter;
    initialQuery: string;
    dismiss: () => void;
  }

  const { editor, adapter, initialQuery, dismiss }: Props = $props();

  let currentScope = $state(untrack(() => adapter.scopeKey()));
  const scopedAdapter = untrack(() => ({ ...adapter, scopeKey: () => currentScope }));
  setExternalReferenceAdapter(scopedAdapter);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  let query = $state(untrack(() => `linear ${initialQuery}`));
  let revision = $state(0);
  let suggestion = $state<SlashSuggestion>();

  export const key = (value: string) =>
    suggestion?.onKeyDown({
      event: new KeyboardEvent("keydown", { key: value }),
      view: editor.view,
      range: { from: 1, to: 2 + query.length },
    });
  export const updateQuery = (value: string) => {
    editor.commands.setContent(`<p>/linear ${value}</p>`);
    query = `linear ${value}`;
  };
  export const syncScope = () => {
    currentScope = adapter.scopeKey();
    revision += 1;
  };
</script>

<QueryClientProvider {client}>
  <div data-scope-revision={revision}>
    <SlashSuggestion
      bind:this={suggestion}
      {editor}
      items={[]}
      range={{ from: 1, to: 2 + query.length } satisfies Range}
      {query}
      menuLabel="Block commands"
      onNoResultsSelect={dismiss}
    />
  </div>
</QueryClientProvider>
