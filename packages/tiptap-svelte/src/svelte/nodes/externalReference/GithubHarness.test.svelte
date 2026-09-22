<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceAdapter } from "./types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { setExternalReferenceAdapter } from "./adapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";

  interface Props {
    adapter: ExternalReferenceAdapter;
    details: GithubReferenceDetails;
    interactive?: boolean;
    editable?: boolean;
    label?: string;
  }

  const { adapter, details, interactive = false, editable = false, label }: Props = $props();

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
    provider="github"
    identifier={details.identifier}
    url={details.url}
    title={details.title}
    {editable}
    {label}
  />
</QueryClientProvider>
