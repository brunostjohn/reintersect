<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { NewConversationLink } from "$lib/components/agents/newConversation";
  import { useFavourites } from "$lib/components/favourites";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import AgentsError from "$lib/components/ui/sidebar/agents/AgentsError.svelte";
  import AgentsSkeleton from "$lib/components/ui/sidebar/agents/AgentsSkeleton.svelte";
  import { getActiveConversationId } from "$lib/components/ui/sidebar/agents/activeConversation";
  import { SIDEBAR_CONVERSATION_LIMIT } from "$lib/components/ui/sidebar/agents/constants";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun, useSidebarSections } from "$lib/preferences";

  const sidebar = Sidebar.useSidebar();
  const agentNoun = useAgentNoun();
  const favourites = useFavourites();
  const sections = useSidebarSections();
  const agentQuery = useZeroQuery(() => getInitialAgentSidebarConversationsPageQuery());

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const current = $derived(
    (agentQuery.current ?? []).flatMap(({ conversation }) =>
      conversation === undefined ? [] : [conversation],
    ),
  );

  let lastCurrent = $state<typeof current>([]);

  $effect(() => {
    if (current.length > 0) lastCurrent = current;
  });

  const rows = $derived.by(() => {
    if (agentQuery.notFound) return [];

    return current.length > 0 ? current : lastCurrent;
  });
  const conversations = $derived(rows.slice(0, SIDEBAR_CONVERSATION_LIMIT));
  const hasMoreConversations = $derived(rows.length > SIDEBAR_CONVERSATION_LIMIT);

  const activeConversationId = $derived(getActiveConversationId());
  const isActiveConversationListed = $derived(
    conversations.some(({ id }) => id === activeConversationId),
  );
  const isActiveConversationFavourited = $derived(
    activeConversationId !== undefined &&
      !sections.isCollapsed("favourites") &&
      favourites.isFavourited({ _tag: "conversation", conversationId: activeConversationId }),
  );
  const pinnedConversationId = $derived(
    isActiveConversationListed || isActiveConversationFavourited ? undefined : activeConversationId,
  );
  const offListQuery = useZeroQuery(() =>
    pinnedConversationId === undefined
      ? undefined
      : queries.ai.conversation({ id: pinnedConversationId }),
  );

  const offListConversation = $derived(
    pinnedConversationId === undefined ? undefined : offListQuery.current,
  );
  const sidebarConversations = $derived(
    offListConversation ? [offListConversation, ...conversations] : conversations,
  );
</script>

<SidebarSection
  sectionKey="agents"
  label={agentNoun.titlePlural}
  loading={agentQuery.incompleteWithData}
  loadingLabel={m.sidebar_agents_loading({ nounPlural: agentNoun.lowerPlural })}
  testId="agentsSidebar"
>
  <Sidebar.Menu>
    {#if agentQuery.error}
      <AgentsError onRetry={() => agentQuery.refetch()} />
    {:else if agentQuery.loading}
      <AgentsSkeleton />
    {:else}
      <Sidebar.MenuItem>
        <Sidebar.MenuButton
          class="text-muted-foreground hover:text-primary desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
          isActive={page.url.pathname === "/agents" &&
              page.state.activeAgentConversationId === undefined}
        >
          {#snippet child({ props })}
            <NewConversationLink {...props} onclick={closeMobileSidebar}>
              <Plus />
              <span>{m.sidebar_agents_new({ nounTitle: agentNoun.title })}</span>
            </NewConversationLink>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
      {#each sidebarConversations as agent (agent.id)}
        <AgentItem {agent} />
      {/each}
      {#if hasMoreConversations}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton
            class="text-muted-foreground hover:text-primary desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
            isActive={page.url.pathname === "/agents/all"}
          >
            {#snippet child({ props })}
              <a
                href={resolve("/agents/all")}
                {...props}
                data-sveltekit-preload-code="viewport"
                onclick={closeMobileSidebar}
              >
                <Ellipsis />
                <span>{m.sidebar_agents_see_more()}</span>
              </a>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/if}
    {/if}
  </Sidebar.Menu>
</SidebarSection>
