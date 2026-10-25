<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { NewConversationLink } from "$lib/components/agents/newConversation";
  import { useConversationPins } from "$lib/components/agents/pins";
  import { useFavourites } from "$lib/components/favourites";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import AgentsError from "$lib/components/ui/sidebar/agents/AgentsError.svelte";
  import AgentsSkeleton from "$lib/components/ui/sidebar/agents/AgentsSkeleton.svelte";
  import { getActiveConversationId } from "$lib/components/ui/sidebar/agents/activeConversation";
  import { SIDEBAR_CONVERSATION_LIMIT } from "$lib/components/ui/sidebar/agents/constants";
  import PinnedAgents from "$lib/components/ui/sidebar/agents/PinnedAgents.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import SidebarSeeMoreRow from "$lib/components/ui/sidebar/SidebarSeeMoreRow.svelte";
  import { preserveSidebarOrder } from "$lib/components/ui/sidebar/sidebarOrder";
  import { useZeroQuery } from "$lib/components/zero";
  import { PinnedRowDnd } from "$lib/dnd/pinnedRowDnd.svelte";
  import { useAgentNoun, useSidebarSections } from "$lib/preferences";
  import AgentsAllPrefetch from "$lib/prefetches/AgentsAllPrefetch.svelte";

  const sidebar = Sidebar.useSidebar();
  const agentNoun = useAgentNoun();
  const favourites = useFavourites();
  const sections = useSidebarSections();
  const agentQuery = useZeroQuery(() => getInitialAgentSidebarConversationsPageQuery());
  const pins = useConversationPins();
  const pinnedDnd = new PinnedRowDnd({
    rows: () =>
      pins.rows.map(({ id, position, conversation }) => ({ id, position, signal: conversation })),
    pins,
    handle: "[data-pinned-agent]",
  });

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
  let carriedConversationId = $state<string>();
  let conversationOrder = $state<ReadonlyArray<string>>([]);
  const orderedRows = $derived(
    preserveSidebarOrder({
      rows: rows.filter(({ id }) => id !== carriedConversationId),
      previousIds: conversationOrder,
      key: ({ id }) => id,
    }),
  );

  $effect(() => {
    const nextOrder = orderedRows.map(({ id }) => id);

    if (
      nextOrder.some((id, index) => conversationOrder[index] !== id) ||
      nextOrder.length !== conversationOrder.length
    ) {
      conversationOrder = nextOrder;
    }
  });

  const conversations = $derived(
    orderedRows.filter(({ id }) => !pins.isPinned(id)).slice(0, SIDEBAR_CONVERSATION_LIMIT),
  );

  const activeConversationId = $derived(getActiveConversationId());
  const isActiveConversationListed = $derived(
    activeConversationId !== undefined &&
      (pins.isPinned(activeConversationId) ||
        conversations.some(({ id }) => id === activeConversationId)),
  );
  const isActiveConversationFavourited = $derived(
    activeConversationId !== undefined &&
      !sections.isCollapsed("favourites") &&
      favourites.isFavourited({ _tag: "conversation", conversationId: activeConversationId }),
  );
  const offListConversationId = $derived.by(() => {
    if (activeConversationId && !(isActiveConversationListed || isActiveConversationFavourited)) {
      return activeConversationId;
    }

    if (
      carriedConversationId &&
      (pins.isPinned(carriedConversationId) ||
        (!sections.isCollapsed("favourites") &&
          favourites.isFavourited({ _tag: "conversation", conversationId: carriedConversationId })))
    )
      return undefined;

    return carriedConversationId;
  });

  $effect(() => {
    if (offListConversationId !== undefined) carriedConversationId = offListConversationId;
  });

  const offListQuery = useZeroQuery(() =>
    offListConversationId === undefined
      ? undefined
      : queries.ai.conversation({ id: offListConversationId }),
  );

  const offListConversation = $derived.by(() => {
    if (offListConversationId === undefined) return undefined;

    const conversation = offListQuery.current;
    if (conversation?.archivedAt != null && conversation.id !== activeConversationId)
      return undefined;

    return conversation;
  });
  const sidebarConversations = $derived(
    offListConversation ? [offListConversation, ...conversations] : conversations,
  );
  const overflowQuery = useZeroQuery(() =>
    queries.ai.sidebarConversations({
      dir: "backward",
      limit: 1,
      excludedConversationIds: [
        ...pins.ids,
        ...sidebarConversations.map(({ id }) => id),
        ...(sections.isCollapsed("favourites")
          ? []
          : favourites.rows.flatMap(({ memberAgentConversation }) =>
              memberAgentConversation ? [memberAgentConversation.id] : [],
            )),
      ],
    }),
  );
  const hasMoreConversations = $derived((overflowQuery.current?.length ?? 0) > 0);
</script>

<SidebarSection
  sectionKey="agents"
  label={agentNoun.titlePlural}
  loading={agentQuery.incompleteWithData}
  loadingLabel={m.sidebar_agents_loading({ nounPlural: agentNoun.lowerPlural })}
  testId="agentsSidebar"
>
  <Sidebar.Menu {@attach pinnedDnd.gaps}>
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
      <PinnedAgents dnd={pinnedDnd} />
      {#each sidebarConversations as agent (agent.id)}
        <AgentItem {agent} />
      {/each}
      {#if hasMoreConversations}
        <SidebarSeeMoreRow
          href={resolve("/agents/all")}
          label={m.sidebar_agents_see_more()}
          active={page.url.pathname === "/agents/all"}
          testId="agentsSeeMoreRow"
        >
          {#snippet prefetch()}
            <AgentsAllPrefetch />
          {/snippet}
        </SidebarSeeMoreRow>
      {/if}
    {/if}
  </Sidebar.Menu>
</SidebarSection>
