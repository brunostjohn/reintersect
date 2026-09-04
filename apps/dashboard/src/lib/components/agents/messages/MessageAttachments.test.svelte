<script lang="ts">
  import type { QueryClient } from "@tanstack/svelte-query";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import MessageAttachments from "./MessageAttachments.svelte";

  interface Props {
    views: readonly MessageAttachmentView[];
    queryClient: QueryClient;
    align?: "start" | "end";
    onsettled?: (fileUploadId: string) => void;
  }

  const { views, queryClient, align, onsettled }: Props = $props();
</script>

<QueryClientProvider client={queryClient}>
  <MessageAttachments {views} {align} {onsettled} />
</QueryClientProvider>
