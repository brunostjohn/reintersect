<script lang="ts">
  import type { AppConversation } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
  import AppConversationPreview from "./AppConversationPreview.svelte";
  import AppConversationPreviewSkeleton from "./AppConversationPreviewSkeleton.svelte";
  import { setAppStreamsStoryZero } from "./appStreamsStoryFixtures";

  interface Props {
    conversations: ReadonlyArray<AppConversation>;
    skeletons?: number;
  }

  const { conversations, skeletons = 0 }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();

  setAppStreamsStoryZero((queryName) => ({
    current: undefined,
    details: queryName === "connect.forCircle" ? COMPLETE : UNKNOWN,
  }));
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background text-foreground">
      <div class="mx-auto w-full max-w-[704px] px-4 py-6">
        {#each conversations as conversation (conversation.id)}
          <AppConversationPreview {conversation} teamSlug="product" />
        {/each}
        {#each Array.from({ length: skeletons }, (_, index) => index) as index (index)}
          <AppConversationPreviewSkeleton />
        {/each}
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
