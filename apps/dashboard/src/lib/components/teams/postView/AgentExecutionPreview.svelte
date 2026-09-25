<script lang="ts">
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
  <MentionErrorCard label="Agent preview unavailable" />
{:else if preview.current}
  <AgentRunPreviewCard run={preview.current} />
{:else if preview.notFound}
  <MentionUnavailableCard label="Conversation unavailable" />
{:else}
  <div role="status" aria-label="Loading agent preview"><MentionCardSkeleton /></div>
{/if}
