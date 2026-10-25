<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { SkeletonContext } from "@reintersect/ui";
  import { AGENT_CONVERSATIONS_PAGE_SIZE } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { useConversationPins } from "$lib/components/agents/pins";
  import { AgentConversationSearchResults } from "$lib/components/agents/search";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import AgentChatRow from "./AgentChatRow.svelte";
  import AgentChatRowSkeleton from "./AgentChatRowSkeleton.svelte";
  import AgentsAllHeader from "./AgentsAllHeader.svelte";
  import { useAgentListState } from "./agentListState.svelte";
  import ListMessage from "./ListMessage.svelte";

  const AGENT_ROW_ITEM_SIZE = 58;
  const SKELETON_TITLE_WIDTHS = ["w-64", "w-48", "w-72", "w-40", "w-56", "w-52", "w-44"] as const;

  const list = useAgentListState();
  const pins = useConversationPins();
  const appShell = useAppShellContext();
  const now = Date.now();
</script>

<div class="px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-10">
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-4">
    <AgentsAllHeader {list} />

    <div class="-mx-3">
      {#if list.searchTerm.length > 0}
        <AgentConversationSearchResults
          ids={list.searchIds}
          query={list.searchTerm}
          searching={list.searching}
          failed={list.searchFailed}
          onRetry={list.retrySearch}
        />
      {:else}
        <ZeroVirtualList
          getScrollElement={() => appShell.mainContent}
          historyKey={list.historyKey}
          listContextParams={list.listContextParams}
          getPageQuery={list.getPageQuery}
          getSingleQuery={list.getSingleQuery}
          toStartRow={list.toStartRow}
          getRowKey={list.getRowKey}
          pageSize={AGENT_CONVERSATIONS_PAGE_SIZE}
          itemSize={AGENT_ROW_ITEM_SIZE}
        >
          {#snippet children(conversation, _index, previousConversation)}
            <AgentChatRow
              {conversation}
              {previousConversation}
              {now}
              pinned={pins.isPinned(conversation.id)}
            />
          {/snippet}

          {#snippet listSkeleton()}
            <SkeletonContext group="agents-all-skeleton" timeToShowMs={300}>
              <div aria-hidden="true">
                {#each SKELETON_TITLE_WIDTHS as titleWidth (titleWidth)}
                  <AgentChatRowSkeleton {titleWidth} />
                {/each}
              </div>
            </SkeletonContext>
          {/snippet}

          {#snippet edgeIndicator()}
            <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
          {/snippet}

          {#snippet error(_error)}
            <ListMessage
              tone="error"
              title={m.agents_list_error_title()}
              action={m.common_actions_try_again()}
              onaction={list.retryList}
            />
          {/snippet}

          {#snippet empty()}
            {#if list.filteredEmptyCopy}
              <ListMessage
                title={list.filteredEmptyCopy.title}
                body={list.filteredEmptyCopy.body}
                action={m.agents_all_show_all()}
                onaction={list.clearFilter}
              />
            {:else}
              <ListMessage
                title={m.agents_list_empty_title()}
                body={m.agents_list_empty_body()}
                action={m.common_labels_new_conversation()}
                href={resolve("/agents")}
              />
            {/if}
          {/snippet}
        </ZeroVirtualList>
      {/if}
    </div>
  </div>
</div>
