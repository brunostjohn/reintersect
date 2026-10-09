<script lang="ts">
  import type { ViewResources } from "@reintersect/connect-svelte/types";
  import ViewerContentScope from "@reintersect/connect-svelte/components/ViewerContentScope";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import ChatMarkdown from "./ChatMarkdown.svelte";

  interface Props {
    content: string;
    resources: ViewResources;
  }

  const { content, resources }: Props = $props();

  const client = new QueryClient();
  const sources = $derived([
    {
      pages: [resources],
      status: "success" as const,
      fetchStatus: "idle" as const,
      error: null,
      refetch: () => undefined,
    },
  ]);
</script>

<QueryClientProvider {client}>
  <ViewerContentScope
    backendUrl="https://api.reintersect.test"
    resources={sources}
    homeHref="/chat/story"
    navigate={() => Promise.resolve()}
  >
    <ChatMarkdown {content} />
  </ViewerContentScope>
</QueryClientProvider>
