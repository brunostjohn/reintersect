<script lang="ts">
  import type { Connection, ConnectionScope } from "@reintersect/backend/schema";
  import type { OwnedConnectionRow } from "$lib/components/connections";
  import type { ProactiveReadState } from "./proactiveReads";
  import type { MyMcpConnectionRow } from "./types";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    CONNECTION_POLL_TIMEOUT_MS,
    ConnectionFlow,
    connectionsInScope,
    connectionsQueryKey,
    dropConnection,
    isOwnedConnection,
    mergeConnections,
    useConnectionCallbackToasts,
    useScopedConnections,
  } from "$lib/components/connections";
  import DisconnectMcpServerDialog from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/DisconnectMcpServerDialog.svelte";
  import {
    gotoWithinSettings,
    navigateWithinSettings,
  } from "$lib/components/ui/settings/settingsNavigation";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import ConnectionRow from "./ConnectionRow.svelte";
  import ConnectionsError from "./ConnectionsError.svelte";
  import ConnectionsSkeleton from "./ConnectionsSkeleton.svelte";
  import McpConnectionRow from "./McpConnectionRow.svelte";
  import { isMcpConnection, withMcpConnections } from "./mcpConnectionRows";
  import OwnedConnectionNotices from "./OwnedConnectionNotices.svelte";
  import { proactiveReadEnabled, proactiveReadTarget } from "./proactiveReads";
  import RemoveConnectionDialog from "./RemoveConnectionDialog.svelte";
  import { useMyMcpConnections } from "./useMyMcpConnections.svelte";

  interface Props {
    connectionScope?: ConnectionScope;
  }

  const { connectionScope = "member" }: Props = $props();

  const ctx = useAuthContext();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();
  const z = useZero();
  // svelte-ignore state_referenced_locally
  const scoped = useScopedConnections(connectionScope);
  const mcp = useMyMcpConnections(() => connectionScope === "member");
  const grantsQuery = useZeroQuery(() =>
    connectionScope === "member" ? queries.proactiveReads.mine({}) : undefined,
  );

  const WORKSPACE_INTEGRATIONS_HREF = "/settings/workspace/integrations";

  const isWorkspace = $derived(connectionScope === "workspace");
  const browseHref = $derived(
    isWorkspace ? "/settings/workspace/agents/connectors/add" : "/settings/agents/connectors/add",
  );

  let search = $state("");
  let removeTarget = $state<Connection | null>(null);
  let removeDialogOpen = $state(false);
  let disconnectTarget = $state<MyMcpConnectionRow | null>(null);
  let disconnectDialogOpen = $state(false);
  let reconnectTarget = $state<Connection | null>(null);
  let reconnectError = $state<string | null>(null);

  const listKey = $derived(connectionsQueryKey(ctx.memberId));

  const connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(ctx.memberId),
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListConnections();
      }),
    }),
  );

  const removeMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (connectedAccountId: string) {
        const client = yield* ConnectionsRPCClient;

        return yield* client.RemoveConnection({ connectedAccountId });
      }),
    }),
  );

  const connections = $derived(
    withMcpConnections(
      mergeConnections({
        composio: connectionsInScope(connectionsQuery.data ?? [], connectionScope),
        owned: scoped.owned,
        workspaceIntegrations: scoped.workspaceIntegrations,
      }),
      mcp.rows,
    ),
  );

  const visibleConnections = $derived.by(() => {
    const term = search.trim().toLowerCase();
    if (!term) return connections;

    return connections.filter(
      ({ toolkitName, toolkitSlug }) =>
        toolkitName.toLowerCase().includes(term) || toolkitSlug.toLowerCase().includes(term),
    );
  });

  const proactiveReadFor = (connection: Connection) =>
    Option.getOrUndefined(
      Option.map(
        proactiveReadTarget(connection),
        (target): ProactiveReadState => ({
          target,
          enabled: grantsQuery.loading
            ? undefined
            : proactiveReadEnabled(grantsQuery.current ?? [], target),
          failed: grantsQuery.error !== undefined,
        }),
      ),
    );

  const flow = new ConnectionFlow({
    timeoutMs: CONNECTION_POLL_TIMEOUT_MS,
    onSettled: (outcome) => {
      const target = reconnectTarget;
      reconnectTarget = null;

      if (target === null) return;

      if (outcome.kind === "connected") {
        void queryClient.invalidateQueries({ queryKey: listKey });
        reconnectError = null;

        return;
      }

      reconnectError =
        outcome.kind === "failed"
          ? m.settings_agents_connectors_reconnect_failed({ toolkit: target.toolkitName })
          : m.settings_agents_connectors_connect_waiting({ toolkit: target.toolkitName });
    },
  });

  const requestReconnect = async (connection: Connection) => {
    if (flow.isStarting || flow.isWaiting) return;

    reconnectError = null;
    reconnectTarget = connection;

    const start = await flow.begin(connection.toolkitSlug, connectionScope);

    if (!start.ok) {
      reconnectTarget = null;
      reconnectError =
        start.reason ??
        m.settings_agents_connectors_reconnect_start_failed({ toolkit: connection.toolkitName });
    }
  };

  useConnectionCallbackToasts({
    onConnected: () => void queryClient.invalidateQueries({ queryKey: listKey }),
    onFailed: (message) => {
      reconnectError = message;
    },
  });

  const requestRemove = (connection: Connection) => {
    removeTarget = connection;
    removeDialogOpen = true;
  };

  const removeOwned = async (target: OwnedConnectionRow) => {
    const { server } = z.mutate(
      mutators.integrations.disconnect({ provider: target.ownedProvider }),
    );
    const result = await server.catch((error) => ({ type: "error" as const, error }));

    if (result.type === "error")
      toast.error(m.settings_agents_connectors_remove_failed({ toolkit: target.toolkitName }));
  };

  const removeComposio = async (target: Connection) => {
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<readonly Connection[]>(listKey);

    dropConnection(queryClient, listKey, target.id);

    try {
      await removeMutation.mutateAsync(target.id);
    } catch {
      if (previous) queryClient.setQueryData(listKey, previous);
      toast.error(m.settings_agents_connectors_remove_failed({ toolkit: target.toolkitName }));
    }
  };

  const confirmRemove = async () => {
    const target = removeTarget;
    if (!target) return;

    removeDialogOpen = false;

    await (isOwnedConnection(target) ? removeOwned(target) : removeComposio(target));
  };

  const requestDisconnect = (connection: MyMcpConnectionRow) => {
    disconnectTarget = connection;
    disconnectDialogOpen = true;
  };

  const confirmDisconnect = () => {
    const target = disconnectTarget;
    if (!target) return;

    disconnectDialogOpen = false;
    mcp.disconnect(target);
  };

  const retryLoad = () => {
    if (connectionsQuery.isError) void connectionsQuery.refetch();
    if (mcp.failed) mcp.refetch();
  };
</script>

{#if removeTarget}
  <RemoveConnectionDialog
    bind:open={removeDialogOpen}
    toolkitName={removeTarget.toolkitName}
    onConfirm={confirmRemove}
  />
{/if}

{#if disconnectTarget}
  <DisconnectMcpServerDialog
    bind:open={disconnectDialogOpen}
    name={disconnectTarget.toolkitName}
    onConfirm={confirmDisconnect}
  />
{/if}

<div class="flex items-center gap-3 pb-4">
  <Input
    placeholder={m.settings_agents_connectors_search_placeholder()}
    class="h-9 min-w-0 flex-1 rounded-md bg-transparent text-base md:max-w-80 md:text-[13px]"
    bind:value={search}
    disabled={connections.length === 0}
  />
  <Button
    class="ml-auto h-9 shrink-0 rounded-md px-3 text-[13px]"
    aria-label={m.settings_agents_connectors_add_label()}
    href={browseHref}
    onclick={(event) => navigateWithinSettings(event, browseHref)}
  >
    <Plus class="size-4" />
    <span class="hidden sm:inline">{m.common_actions_add()}</span>
  </Button>
</div>

{#if !isWorkspace}
  <OwnedConnectionNotices
    stale={scoped.stale}
    reconnectingId={reconnectTarget?.id ?? null}
    onReconnect={(connection) => void requestReconnect(connection)}
  />
{/if}

{#if reconnectError}
  <p class="pb-3 text-[13px] text-destructive" role="alert">{reconnectError}</p>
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

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if (connectionsQuery.isError || mcp.failed) && connections.length === 0}
    <ConnectionsError onRetry={retryLoad} />
  {:else if (connectionsQuery.isPending || mcp.loading) && connections.length === 0}
    <ConnectionsSkeleton />
  {:else if connections.length === 0}
    <div class="flex min-h-56 flex-col items-center justify-center px-6 text-center">
      <h4 class="font-medium">
        {isWorkspace
          ? m.settings_agents_connectors_workspace_empty_title()
          : m.settings_agents_connectors_empty_title()}
      </h4>
      <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
        {#if isWorkspace}
          {m.settings_agents_connectors_workspace_empty_description({
            nounPlural: agentNoun.lowerPlural,
          })}
        {:else}
          {m.settings_agents_connectors_connect_app_personal({ nounPlural: agentNoun.lowerPlural })}
        {/if}
      </p>
      <Button
        class="mt-4"
        size="sm"
        href={browseHref}
        onclick={(event) => navigateWithinSettings(event, browseHref)}
      >
        <Plus class="size-3.5" />
        {m.settings_agents_connectors_add_label()}
      </Button>
    </div>
  {:else if visibleConnections.length === 0}
    <div class="flex min-h-40 flex-col items-center justify-center px-6 text-center">
      <p class="text-sm font-medium">{m.settings_agents_connectors_no_matches()}</p>
      <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
        {m.settings_agents_connectors_no_connected_match({ query: search.trim() })}
      </p>
    </div>
  {:else}
    {#each visibleConnections as connection, index (connection.id)}
      {#if isMcpConnection(connection)}
        <McpConnectionRow
          {connection}
          proactiveRead={isWorkspace ? undefined : proactiveReadFor(connection)}
          onRequestDisconnect={requestDisconnect}
        />
      {:else}
        <ConnectionRow
          {connection}
          reconnecting={reconnectTarget?.id === connection.id}
          proactiveRead={isWorkspace ? undefined : proactiveReadFor(connection)}
          onRequestRemove={requestRemove}
          onRequestReconnect={(target) => void requestReconnect(target)}
          onRequestManage={() => gotoWithinSettings(WORKSPACE_INTEGRATIONS_HREF)}
        />
      {/if}
      {#if index < visibleConnections.length - 1}
        <div class="border-t border-border/70"></div>
      {/if}
    {/each}
  {/if}
</div>
