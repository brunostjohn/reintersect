<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { IntegrationInsertTarget, IntegrationSlashAdapter } from "./types.ts";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { setIntegrationInsertTarget } from "./adapter.ts";
  import IntegrationSearch from "./IntegrationSearch.svelte";

  interface Props {
    editor: Editor;
    adapter: IntegrationSlashAdapter;
    query: string;
    target: IntegrationInsertTarget | undefined;
  }

  const { editor, adapter, query, target }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  setIntegrationInsertTarget(() => target);
  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  {#if adapter.apps[0]}
    <IntegrationSearch
      {editor}
      {adapter}
      app={adapter.apps[0]}
      {query}
      range={{ from: 1, to: 7 + query.length }}
      dismiss={() => undefined}
    />
  {/if}
</QueryClientProvider>
