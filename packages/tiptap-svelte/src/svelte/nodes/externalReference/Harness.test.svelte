<script lang="ts">
  import type { ExternalReferenceAdapter } from "./types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";

  interface Props {
    adapter: ExternalReferenceAdapter;
    interactive?: boolean;
    editable?: boolean;
    label?: string;
  }

  const { adapter, interactive = false, editable = false, label }: Props = $props();

  setExternalReferenceAdapter(untrack(() => adapter));
  let enabled = $state(untrack(() => interactive));
  setRichContentInteractive(() => enabled);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  export const activate = () => {
    enabled = true;
  };
</script>

<QueryClientProvider {client}>
  <ExternalReferenceNode
    provider="linear"
    identifier="REI-123"
    url="https://linear.app/example/issue/REI-123"
    title="Demo issue"
    {editable}
    {label}
  />
</QueryClientProvider>
