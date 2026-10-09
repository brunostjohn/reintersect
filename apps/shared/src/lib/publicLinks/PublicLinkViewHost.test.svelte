<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ViewerContentScope from "@reintersect/connect-svelte/components/ViewerContentScope";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import PublicDecisionView from "./PublicDecisionView.svelte";
  import PublicPostView from "./PublicPostView.svelte";
  import { snapshotSources } from "./snapshotSources";

  interface Props {
    link: PublicLinkWire;
  }

  const { link }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
</script>

<QueryClientProvider {client}>
  <ViewerContentScope
    backendUrl="https://api.reintersect.test"
    resources={snapshotSources(link)}
    homeHref="/post/test"
    navigate={() => Promise.resolve()}
  >
    {#if link.kind === "post"}
      <PublicPostView {link} />
    {:else if link.kind === "decision"}
      <PublicDecisionView {link} />
    {/if}
  </ViewerContentScope>
</QueryClientProvider>
