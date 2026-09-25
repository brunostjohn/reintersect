<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
  } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import AgentRunPreviewCard from "./AgentRunPreviewCard.svelte";

  interface Props {
    conversationId: string;
  }

  const { conversationId }: Props = $props();

  const preview = useZeroQuery(() => queries.ai.executionPreview({ id: conversationId }), {
    ttl: "1m",
  });
</script>

{#if preview.error}
  <MentionErrorCard label={m.circles_event_agent_preview_unavailable()} />
{:else if preview.current}
  <AgentRunPreviewCard run={preview.current} />
{:else if preview.notFound}
  <MentionUnavailableCard label={m.mentions_agent_conversation_unavailable()} />
{:else}
  <div role="status" aria-label={m.circles_event_agent_preview_loading()}>
    <MentionCardSkeleton />
  </div>
{/if}
