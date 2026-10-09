<script lang="ts">
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import ViewerContentScope from "@reintersect/connect-svelte/components/ViewerContentScope";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { snapshotSources } from "$lib/publicLinks/snapshotSources";
  import PublicChatView from "./PublicChatView.svelte";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "agentChat" }>;
  }

  const { link }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
</script>

<QueryClientProvider {client}>
  <ViewerContentScope
    backendUrl="https://api.reintersect.test"
    resources={snapshotSources(link)}
    homeHref="/chat/test"
    navigate={() => Promise.resolve()}
  >
    <PublicChatView {link} />
  </ViewerContentScope>
</QueryClientProvider>
