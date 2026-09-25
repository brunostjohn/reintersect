<script lang="ts">
  import type { ConnectionScope, ToolkitSummary } from "@reintersect/backend/schema";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Skeleton } from "@reintersect/ui";
  import { createInfiniteQuery, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { Debounced, watch } from "runed";
  import { toast } from "svelte-sonner";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    CONNECTION_POLL_TIMEOUT_MS,
    ConnectionFlow,
    connectionCatalogQueryKey,
    connectionsInScope,
    connectionsQueryKey,
    dropConnection,
    patchConnectionStatus,
    presentToolkitSummary,
    seedConnection,
    useScopedConnections,
  } from "$lib/components/connections";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import ToolkitRow from "./ToolkitRow.svelte";

  interface ToolkitPage {
    readonly items: readonly ToolkitSummary[];
    readonly nextCursor: string | null;
  }

  interface Props {
    connectionScope?: ConnectionScope;
  }

  const PREFETCH_VIEWPORTS = 1.5;
  const SKELETON_ROWS = 8;

  const { connectionScope = "member" }: Props = $props();

  const ctx = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();
  const appShell = useAppShellContext();
  // svelte-ignore state_referenced_locally
  const scoped = useScopedConnections(connectionScope);

  const isWorkspace = $derived(connectionScope === "workspace");
  const connectionsHref = $derived(
    isWorkspace ? "/settings/workspace/agents/connectors" : "/settings/agents/connectors",
  );

  let search = $state("");
  let selectedToolkit = $state<ToolkitSummary | null>(null);
  let pendingAccountId = $state<string | null>(null);
  let flowError = $state<string | null>(null);
  let listContainer = $state<HTMLDivElement | null>(null);
  let listStartMargin = $state(0);
  let scrollOffset = $state(0);
  let handle = $state<VirtualizerHandle>();

  const debouncedSearch = new Debounced(() => search.trim(), 250);
  const listKey = $derived(connectionsQueryKey(ctx.memberId));

  const catalogQuery = createInfiniteQuery(() =>
    eq.infiniteQueryOptions({
      queryKey: connectionCatalogQueryKey(ctx.memberId, debouncedSearch.current),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (lastPage: ToolkitPage) => lastPage.nextCursor ?? undefined,
      queryFn: Effect.fnUntraced(function* ({ pageParam }) {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListAvailableToolkits({
          search: debouncedSearch.current || undefined,
          cursor: pageParam,
        });
      }),
    }),
  );

  const connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(ctx.memberId),
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListConnections();
      }),
    }),
  );

  const toolkits = $derived.by(() => {
    const bySlug = new Map<string, ToolkitSummary>();

    for (const page of catalogQuery.data?.pages ?? []) {
      for (const toolkit of (page as ToolkitPage).items) {
        if (!bySlug.has(toolkit.slug)) {
          bySlug.set(toolkit.slug, presentToolkitSummary(toolkit));
        }
      }
    }

    return [...bySlug.values()];
  });
  const connectedSlugs = $derived(
    new Set(
      [
        ...connectionsInScope(connectionsQuery.data ?? [], connectionScope),
        ...scoped.owned,
        ...scoped.workspaceIntegrations,
      ].map(({ toolkitSlug }) => toolkitSlug),
    ),
  );

  const flow = new ConnectionFlow({
    timeoutMs: CONNECTION_POLL_TIMEOUT_MS,
    onSettled: (outcome) => {
      const toolkit = selectedToolkit;
      const seededAccountId = pendingAccountId;
      selectedToolkit = null;
      pendingAccountId = null;

      if (toolkit === null) return;

      if (outcome.kind === "connected") {
        patchConnectionStatus(queryClient, listKey, outcome.connectedAccountId, "ACTIVE");
        flowError = null;
        toast.success(
          m.settings_agents_connectors_toolkit_connected_toast({ toolkit: toolkit.name }),
        );

        return;
      }

      if (seededAccountId !== null) dropConnection(queryClient, listKey, seededAccountId);

      flowError =
        outcome.kind === "failed"
          ? m.settings_agents_connectors_connect_failed({ toolkit: toolkit.name })
          : m.settings_agents_connectors_connect_waiting({ toolkit: toolkit.name });
    },
  });

  const connect = async (toolkit: ToolkitSummary) => {
    flowError = null;
    selectedToolkit = toolkit;

    const start = await flow.begin(toolkit.slug, connectionScope);

    if (!start.ok) {
      selectedToolkit = null;
      pendingAccountId = null;
      flowError =
        start.reason ??
        m.settings_agents_connectors_connect_start_failed({ toolkit: toolkit.name });

      return;
    }

    if ("handedOffToProvider" in start) return;

    pendingAccountId = start.connectedAccountId;

    seedConnection(queryClient, listKey, {
      connectedAccountId: start.connectedAccountId,
      toolkitSlug: toolkit.slug,
      toolkitName: toolkit.name,
      status: "INITIATED",
      scope: connectionScope,
    });
  };

  const isNearEnd = () => {
    if (handle === undefined) return false;

    const viewport = handle.getViewportSize();

    return handle.getScrollSize() - viewport - scrollOffset <= viewport * PREFETCH_VIEWPORTS;
  };

  const loadMoreIfNeeded = () => {
    if (!catalogQuery.hasNextPage || catalogQuery.isFetchingNextPage) return;
    if (!isNearEnd()) return;

    void catalogQuery.fetchNextPage();
  };

  const measureStartMargin = () => {
    const scroller = appShell.mainContent;

    if (scroller === null || listContainer === null) return;

    listStartMargin =
      listContainer.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
  };

  const onScroll = (offset: number) => {
    scrollOffset = offset;

    loadMoreIfNeeded();
  };

  watch(
    () => [listContainer, flowError, flow.redirectUrl, catalogQuery.isPending] as const,
    () => measureStartMargin(),
  );

  watch(
    () => [toolkits.length, catalogQuery.isFetchingNextPage] as const,
    () => loadMoreIfNeeded(),
  );

  watch(
    () => debouncedSearch.current,
    () => appShell.mainContent?.scrollTo({ top: listStartMargin }),
  );
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <a
    href={resolve(connectionsHref)}
    onclick={(event) => navigateWithinSettings(event, connectionsHref)}
    class="mb-6 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
  >
    <ArrowLeft class="size-3.5" />
    {m.common_labels_connectors()}
  </a>

  <header class="mb-6">
    <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">
      {m.settings_agents_connectors_browse_title()}
    </h1>
    <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">
      {#if isWorkspace}
        {m.settings_agents_connectors_browse_workspace_description({
          nounPlural: agentNoun.lowerPlural,
        })}
      {:else}
        {m.settings_agents_connectors_connect_app_personal({ nounPlural: agentNoun.lowerPlural })}
      {/if}
    </p>
  </header>

  <div class="relative mb-3">
    <Search
      class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
    />
    <Input
      placeholder={m.settings_agents_connectors_search_apps_placeholder()}
      class="h-9 rounded-md bg-transparent pl-9 text-base md:text-[13px]"
      bind:value={search}
    />
  </div>

  {#if flowError}
    <p class="mb-3 text-[13px] text-destructive" role="alert">{flowError}</p>
  {/if}

  {#if flow.redirectUrl}
    <Button
      variant="outline"
      size="sm"
      class="mb-3 justify-start text-[13px]"
      href={flow.redirectUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLink class="size-3.5" />
      {m.common_feedback_didnt_open_continue_in_new_tab()}
    </Button>
  {/if}

  <div
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
    bind:this={listContainer}
  >
    {#if catalogQuery.isPending}
      <div class="py-1">
        {#each Array.from({ length: SKELETON_ROWS }, (_, index) => index) as row (row)}
          <div class="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
            <Skeleton class="size-6 shrink-0 rounded" />
            <div class="min-w-0 flex-1 space-y-1.5">
              <Skeleton class="h-4 w-28" />
              <Skeleton class="h-3 w-44" />
            </div>
          </div>
        {/each}
      </div>
    {:else if toolkits.length === 0}
      <div class="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
        <p class="text-sm font-medium">{m.settings_agents_connectors_no_apps_found()}</p>
        <p class="mt-1 max-w-xs text-[13px] text-muted-foreground">
          {#if debouncedSearch.current}
            {m.settings_agents_connectors_no_apps_match({ query: debouncedSearch.current })}
          {:else}
            {m.settings_agents_connectors_catalogue_load_failed()}
          {/if}
        </p>
      </div>
    {:else if appShell.mainContent}
      <Virtualizer
        bind:this={handle}
        data={toolkits}
        getKey={(toolkit) => toolkit.slug}
        scrollRef={appShell.mainContent}
        startMargin={listStartMargin}
        onscroll={onScroll}
      >
        {#snippet children(toolkit)}
          <ToolkitRow
            {toolkit}
            connected={connectedSlugs.has(toolkit.slug)}
            busy={selectedToolkit?.slug === toolkit.slug}
            disabled={flow.isStarting || flow.isWaiting}
            onSelect={connect}
          />
        {/snippet}
      </Virtualizer>

      {#if catalogQuery.isFetchingNextPage}
        <p
          class="flex items-center justify-center gap-2 py-3 text-[13px] text-muted-foreground"
          aria-live="polite"
        >
          <LoaderCircle class="size-3.5 animate-spin" />
          {m.settings_agents_connectors_loading_more_apps()}
        </p>
      {/if}
    {/if}
  </div>

  <div class="h-6 shrink-0"></div>
</section>
