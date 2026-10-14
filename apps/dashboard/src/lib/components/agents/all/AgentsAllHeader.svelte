<script lang="ts">
  import type { useAgentListState } from "./agentListState.svelte";
  import { AgentConversationSearchInput } from "$lib/components/agents/search";
  import { useAgentNoun } from "$lib/preferences";
  import AgentFilterMenu from "./AgentFilterMenu.svelte";

  interface Props {
    list: ReturnType<typeof useAgentListState>;
  }

  const { list }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<div class="@container/agents-head">
  <header class="flex flex-wrap items-center gap-x-2 gap-y-3 @[36rem]/agents-head:flex-nowrap">
    <h1 class="mr-auto min-w-0 truncate text-2xl font-semibold tracking-tight">
      {agentNoun.titlePlural}
    </h1>
    <AgentFilterMenu filter={list.filter} onfilter={(filter) => (list.filter = filter)} />
    {#if list.searchEnabled}
      <AgentConversationSearchInput
        bind:value={list.search}
        placeholder={list.searchPlaceholder}
        searching={list.searching}
        class="h-9 w-full rounded-md border-border/70 bg-transparent px-2.5 @[36rem]/agents-head:h-8 @[36rem]/agents-head:w-64 [&_input]:md:text-[13px] [&_svg]:size-3.5"
      />
    {/if}
  </header>
</div>
