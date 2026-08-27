<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { AgentConversationFilter } from "@reintersect/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import {
    AGENT_CONVERSATIONS_PAGE_SIZE,
    getAgentConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import AgentConversationFilters from "$lib/components/agents/AgentConversationFilters.svelte";
  import AgentConversationRow from "$lib/components/agents/AgentConversationRow.svelte";
  import AgentConversationRowSkeleton from "$lib/components/agents/AgentConversationRowSkeleton.svelte";
  import AgentConversationsEmptyState from "$lib/components/agents/AgentConversationsEmptyState.svelte";
  import AgentConversationsErrorState from "$lib/components/agents/AgentConversationsErrorState.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  type AgentConversationRowType = QueryResultType<typeof queries.ai.conversations>[number];

  interface AgentConversationStartRow {
    id: string;
    lastMessageAt: number;
  }

  const AGENT_CONVERSATION_ITEM_SIZE = 56;
  const SKELETON_TITLE_WIDTHS = [
    "w-56",
    "w-40",
    "w-64",
    "w-44",
    "w-52",
    "w-36",
    "w-48",
    "w-60",
  ] as const;

  const appShell = useAppShellContext();
  const auth = useAuthContext();
  const agentNoun = useAgentNoun();

  const filteredEmptyCopy = $derived({
    running: {
      title: "No conversations are running",
      body: `${agentNoun.titlePlural} that are currently responding will show up here.`,
    },
    failed: {
      title: "No failed conversations",
      body: "Conversations whose last response failed will show up here.",
    },
    sharedWithMe: {
      title: "Nothing shared with you yet",
      body: "Conversations teammates share with you will show up here.",
    },
    sharedByMe: {
      title: "You haven't shared any conversations",
      body: "Share a conversation from its page to work on it together.",
    },
  });

  const filterStore = useQueryState(
    "filter",
    parseAsStringLiteral<AgentConversationFilter>([
      "running",
      "failed",
      "sharedWithMe",
      "sharedByMe",
    ]),
  );

  let retryEpoch = $state(0);

  const retry = () => {
    retryEpoch += 1;
  };

  const toStartRow = ({
    id,
    lastMessageAt,
  }: AgentConversationRowType): AgentConversationStartRow => ({ id, lastMessageAt });

  const getRowKey = ({ id }: AgentConversationRowType) => id;
</script>

<AgentConversationFilters bind:filter={filterStore.current} />
<div class="min-h-14 overflow-clip rounded-xl border">
  <ZeroVirtualList
    getScrollElement={() => appShell.mainContent}
    historyKey={`agent-conversations-${auth.memberId}-${filterStore.current ?? "all"}`}
    listContextParams={{ memberId: auth.memberId, retryEpoch, filter: filterStore.current }}
    getPageQuery={({ limit, start, dir }) => ({
    query: getAgentConversationsPageQuery({
      limit,
      start,
      dir,
      filter: filterStore.current ?? undefined,
    }),
    options: { ttl: "5m" },
  })}
    getSingleQuery={({ id }) => ({
    query: queries.ai.conversation({ id }),
    options: { ttl: "5m" },
  })}
    {toStartRow}
    {getRowKey}
    pageSize={AGENT_CONVERSATIONS_PAGE_SIZE}
    itemSize={AGENT_CONVERSATION_ITEM_SIZE}
  >
    {#snippet children(conversation, _index, previousConversation)}
      <AgentConversationRow {conversation} {previousConversation} />
    {/snippet}

    {#snippet listSkeleton()}
      <SkeletonContext group="agent-conversations-skeleton" timeToShowMs={300}>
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
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet error(_error)}
      <AgentConversationsErrorState onRetry={retry} />
    {/snippet}

    {#snippet empty()}
      {#if filterStore.current}
        {@const copy = filteredEmptyCopy[filterStore.current]}
        <div class="flex flex-col items-center gap-3 py-16 text-center">
          <p class="font-medium">{copy.title}</p>
          <p class="text-sm text-balance text-muted-foreground">{copy.body}</p>
        </div>
      {:else}
        <AgentConversationsEmptyState />
      {/if}
    {/snippet}
  </ZeroVirtualList>
</div>
