<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Plus from "@lucide/svelte/icons/plus";
  import { cn, mergeProps, Sidebar } from "@reintersect/ui";
  import { getInitialAgentSidebarConversationsPageQuery, queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
  import AgentsError from "$lib/components/ui/sidebar/agents/AgentsError.svelte";
  import AgentsSkeleton from "$lib/components/ui/sidebar/agents/AgentsSkeleton.svelte";
  import { getActiveConversationId } from "$lib/components/ui/sidebar/agents/activeConversation";
  import { SIDEBAR_CONVERSATION_LIMIT } from "$lib/components/ui/sidebar/agents/constants";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  const sidebar = Sidebar.useSidebar();
  const agentNoun = useAgentNoun();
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
  const offListQuery = useZeroQuery(() =>
    activeConversationId && !isActiveConversationListed
      ? queries.ai.conversation({ id: activeConversationId })
      : undefined,
  );

  const offListConversation = $derived(
    isActiveConversationListed ? undefined : offListQuery.current,
  );
  const sidebarConversations = $derived(
    offListConversation ? [offListConversation, ...conversations] : conversations,
  );
</script>

<Sidebar.Group {...testIdProps("agentsSidebar")}>
  <Sidebar.GroupLabel>
    {#snippet child({ props })}
      <div
        {...mergeProps(props, {
            class: cn(
              props.class as string | undefined,
              "flex w-full min-w-0 items-center justify-start gap-2 font-semibold uppercase",
            ),
          })}
      >
        <span>{agentNoun.titlePlural}</span>
        {#if agentQuery.incompleteWithData}
          <StaggeredShow delay={300}>
            <LoaderCircle
              class="size-3.5 shrink-0 animate-spin text-muted-foreground"
              aria-label="Loading {agentNoun.lowerPlural}"
            />
          </StaggeredShow>
        {/if}
      </div>
    {/snippet}
  </Sidebar.GroupLabel>
  <Sidebar.GroupContent>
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
              <a
                href={resolve("/agents")}
                {...props}
                data-sveltekit-preload-code="viewport"
                onclick={closeMobileSidebar}
              >
                <Plus />
                <span>New {agentNoun.title}</span>
              </a>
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
                  <span>See more</span>
                </a>
              {/snippet}
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        {/if}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
