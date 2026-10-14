<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewerChatRowFacts, ViewerNeighbour } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { useConnectHydration } from "./connectHydration.svelte";
  import ViewerChatDaySeparator from "./ViewerChatDaySeparator.svelte";
  import { continuesChatGroup, startsChatDay } from "./viewerChat";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    facts: ViewerChatRowFacts;
    previous: ViewerNeighbour<ViewerChatRowFacts>;
    topic: boolean;
    children: Snippet<[boolean]>;
  }

  const { facts, previous, topic, children }: Props = $props();

  const hydration = useConnectHydration();
  const viewer = useViewerContent();

  const day = $derived(startsChatDay({ row: facts, previous, local: hydration.current }));
  const grouped = $derived(
    !day && continuesChatGroup({ row: facts, previous, local: hydration.current, topic }),
  );
</script>

{#if day}
  <ViewerChatDaySeparator at={facts.at} />
{/if}

<svelte:boundary onerror={(error) => viewer?.reportError(error)}>
  {@render children(grouped)}

  {#snippet failed()}
    <p
      class="py-2 pl-[3.25rem] pr-2 text-[13px] leading-5 text-muted-foreground"
      data-testid="connect-viewer-chat-row-failed"
    >
      {m.connect_viewer_chat_message_render_failed()}
    </p>
  {/snippet}
</svelte:boundary>
