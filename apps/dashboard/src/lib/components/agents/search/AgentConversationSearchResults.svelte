<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { AgentConversationRow, AgentConversationRowSkeleton } from "$lib/components/agents/rows";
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
  <div class="flex flex-col items-center gap-3 py-16 text-center">
    <p class="font-medium">{m.agents_search_failed_title()}</p>
    <p class="text-sm text-balance text-muted-foreground">
      {m.agents_search_failed_body()}
    </p>
    <button
      type="button"
      onclick={onRetry}
      class="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {m.common_actions_try_again()}
    </button>
  </div>
{:else if searching || resolving}
  <SkeletonContext group="agent-conversation-search-skeleton" timeToShowMs={300}>
    <div>
      <div class="flex items-center border-b bg-muted/30 px-4 py-2">
        <Skeleton class="h-4 w-24" />
      </div>
      <div class="divide-y">
        {#each SKELETON_TITLE_WIDTHS as titleWidth (titleWidth)}
          <AgentConversationRowSkeleton {titleWidth} />
        {/each}
      </div>
    </div>
  </SkeletonContext>
{:else if ordered.length === 0}
  <div class="flex flex-col items-center gap-3 py-16 text-center">
    <p class="font-medium">{m.agents_search_no_results_title({ query })}</p>
    <p class="text-sm text-balance text-muted-foreground">
      {m.agents_search_no_results_body()}
    </p>
  </div>
{:else}
  <div class="divide-y">
    {#each ordered as conversation (conversation.id)}
      <AgentConversationRow {conversation} previousConversation={null} />
    {/each}
  </div>
{/if}
