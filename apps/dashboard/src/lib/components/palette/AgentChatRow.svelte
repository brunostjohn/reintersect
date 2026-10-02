<script lang="ts">
  import type { AgentConversationSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import AgentAvatar from "$lib/components/agents/rows/AgentAvatar.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: AgentConversationSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const agentNoun = useAgentNoun();
  const prefetch = useAgentConversationPrefetchIntent(() => ({ id: result.id }));
</script>

<PaletteRow {result} {onSelect} framed={false} {@attach prefetch.intent}>
  {#snippet leading()}
    <AgentAvatar conversationId={result.id} class="size-8 [&_svg]:!size-full" />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {m.palette_row_agent_chat_context({ nounTitle: agentNoun.title })}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}
</PaletteRow>
