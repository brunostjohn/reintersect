<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import AgentChatRow from "$lib/components/agents/all/AgentChatRow.svelte";
  import AgentChatRowSkeleton from "$lib/components/agents/all/AgentChatRowSkeleton.svelte";
  import ListMessage from "$lib/components/agents/all/ListMessage.svelte";
  import { useConversationPins } from "$lib/components/agents/pins";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    ids: ReadonlyArray<string>;
    query: string;
    searching: boolean;
    failed: boolean;
    onRetry: () => void;
  }

  const { ids, query, searching, failed, onRetry }: Props = $props();

  const SKELETON_TITLE_WIDTHS = ["w-56", "w-40", "w-64", "w-44"] as const;

  const pins = useConversationPins();
  const conversationsQuery = useZeroQuery(() =>
    ids.length === 0 ? undefined : queries.ai.conversationsByIds({ ids }),
  );
  const rows = $derived(conversationsQuery.current ?? []);
  const ordered = $derived(
    Array.filterMap(ids, (id) => Array.findFirst(rows, (conversation) => conversation.id === id)),
  );
  const resolving = $derived(ids.length > 0 && ordered.length === 0 && !conversationsQuery.error);
</script>

{#if failed}
  <ListMessage
    tone="error"
    title={m.agents_search_failed_title()}
    body={m.agents_search_failed_body()}
    action={m.common_actions_try_again()}
    onaction={onRetry}
  />
{:else if searching || resolving}
  <SkeletonContext group="agent-conversation-search-skeleton" timeToShowMs={300}>
    <div aria-hidden="true">
      {#each SKELETON_TITLE_WIDTHS as titleWidth (titleWidth)}
        <AgentChatRowSkeleton {titleWidth} />
      {/each}
    </div>
  </SkeletonContext>
{:else if ordered.length === 0}
  <ListMessage
    title={m.agents_search_no_results_title({ query })}
    body={m.agents_search_no_results_body()}
  />
{:else}
  <div>
    {#each ordered as conversation (conversation.id)}
      <AgentChatRow
        {conversation}
        previousConversation={null}
        pinned={pins.isPinned(conversation.id)}
      />
    {/each}
  </div>
{/if}
