<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { AgentConversationFilter } from "@reintersect/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import {
    AGENT_CONVERSATIONS_PAGE_SIZE,
    getAgentConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import { resource } from "runed";
  import { analytics } from "$lib/analytics";
  import {
    AgentConversationFilters,
    AgentConversationRow,
    AgentConversationRowSkeleton,
    AgentConversationsEmptyState,
    AgentConversationsErrorState,
  } from "$lib/components/agents/rows";
  import {
    AgentConversationSearchInput,
    AgentConversationSearchResults,
    searchAgentConversationIds,
  } from "$lib/components/agents/search";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { localRuntime } from "$lib/constants";
  import { useMemoryExtrasFeature } from "$lib/hooks";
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
  const extras = useMemoryExtrasFeature();

  const filteredEmptyCopy = $derived({
    running: {
      title: m.agents_list_empty_running_title(),
      body: m.agents_list_empty_running_body({ nounTitlePlural: agentNoun.titlePlural }),
    },
    failed: {
      title: m.agents_list_empty_failed_title(),
      body: m.agents_list_empty_failed_body(),
    },
    sharedWithMe: {
      title: m.agents_list_empty_shared_with_me_title(),
      body: m.agents_list_empty_shared_with_me_body(),
    },
    sharedByMe: {
      title: m.agents_list_empty_shared_by_me_title(),
      body: m.agents_list_empty_shared_by_me_body(),
    },
    archived: {
      title: m.agents_list_empty_archived_title(),
      body: m.agents_list_empty_archived_body(),
    },
  });

  const filterStore = useQueryState(
    "filter",
    parseAsStringLiteral<AgentConversationFilter>([
      "running",
      "failed",
      "sharedWithMe",
      "sharedByMe",
      "archived",
    ]),
  );

  let retryEpoch = $state(0);
  let searchEpoch = $state(0);
  let search = $state("");

  const searchEnabled = $derived(extras.current);
  const searchTerm = $derived(searchEnabled ? search.trim() : "");
  const searchResults = resource(
    [() => searchTerm, () => auth.meilisearchToken, () => auth.userId, () => searchEpoch],
    async ([term, token, userId], _previous, { signal }) => {
      if (term.length === 0) return { ids: [], term };
      if (!(token && userId)) return undefined;

      return { ids: await searchAgentConversationIds(term, { signal, token, userId }), term };
    },
    { debounce: 200, lazy: true },
  );
  const settledSearch = $derived(
    searchResults.current?.term === searchTerm ? searchResults.current : undefined,
  );
  const searchFailed = $derived(searchTerm.length > 0 && searchResults.error !== undefined);
  const searching = $derived(searchTerm.length > 0 && settledSearch === undefined && !searchFailed);

  const trackedSearches = new Set<string>();

  $effect(() => {
    if (!settledSearch || settledSearch.term.length < 2) return;
    if (trackedSearches.has(settledSearch.term)) return;

    trackedSearches.add(settledSearch.term);
    analytics.capture("search_performed", {
      filter: "agent_conversations",
      query_length: settledSearch.term.length,
      result_count: settledSearch.ids.length,
      search_mode: localRuntime ? "keyword" : "hybrid",
      search_surface: "agent_conversations",
    });
  });

  const retryList = () => {
    retryEpoch += 1;
  };

  const retrySearch = () => {
    searchEpoch += 1;
  };

  const toStartRow = ({
    id,
    lastMessageAt,
  }: AgentConversationRowType): AgentConversationStartRow => ({ id, lastMessageAt });

  const getRowKey = ({ id }: AgentConversationRowType) => id;
</script>

{#if searchEnabled}
  <AgentConversationSearchInput
    bind:value={search}
    placeholder={m.agents_list_search_placeholder({ nounPlural: agentNoun.lowerPlural })}
    {searching}
  />
{/if}

<AgentConversationFilters bind:filter={filterStore.current} />
<div class="min-h-14 overflow-clip rounded-xl border">
  {#if searchTerm.length > 0}
    <AgentConversationSearchResults
      ids={settledSearch?.ids ?? []}
      query={searchTerm}
      {searching}
      failed={searchFailed}
      onRetry={retrySearch}
    />
  {:else}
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
        query: queries.ai.listedConversation({ id, filter: filterStore.current ?? undefined }),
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
        <AgentConversationsErrorState onRetry={retryList} />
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
  {/if}
</div>
