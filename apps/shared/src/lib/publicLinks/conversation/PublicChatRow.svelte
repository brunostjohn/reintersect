<script lang="ts">
  import type { ViewerChatRowView, ViewerNeighbour } from "@reintersect/connect-svelte/types";
  import type { PublicChatEventWire } from "$lib/publicLinks/chatMessages/messageView";
  import {
    chatViewFacts,
    continuesChatGroup,
    startsChatDay,
  } from "@reintersect/connect-svelte/chat";
  import ViewerChatDaySeparator from "@reintersect/connect-svelte/components/ViewerChatDaySeparator";
  import ViewerChatMessage from "@reintersect/connect-svelte/components/ViewerChatMessage";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { m } from "@reintersect/copy/messages";
  import PublicChatItemRow from "./PublicChatItemRow.svelte";

  interface Props {
    row: ViewerChatRowView;
    previous: ViewerNeighbour<ViewerChatRowView>;
    event: PublicChatEventWire | undefined;
    local: boolean;
  }

  const { row, previous, event, local }: Props = $props();

  const viewer = useViewerContent();

  const facts = $derived(chatViewFacts(row));
  const previousFacts = $derived(
    previous === null || previous === undefined ? previous : chatViewFacts(previous),
  );
  const day = $derived(startsChatDay({ row: facts, previous: previousFacts, local }));
  const grouped = $derived(
    !day && continuesChatGroup({ row: facts, previous: previousFacts, local, topic: false }),
  );
</script>

{#if day}
  <ViewerChatDaySeparator at={facts.at} inset={false} />
{/if}

<svelte:boundary onerror={(error) => viewer?.reportError(error)}>
  {#if row.kind === "message"}
    <ViewerChatMessage message={row.message} {grouped} />
  {:else if event}
    <PublicChatItemRow item={event} />
  {/if}

  {#snippet failed()}
    <p
      class="py-2 pl-[3.25rem] pr-2 text-[13px] leading-5 text-muted-foreground"
      data-testid="public-chat-row-failed"
    >
      {m.connect_viewer_chat_message_render_failed()}
    </p>
  {/snippet}
</svelte:boundary>
