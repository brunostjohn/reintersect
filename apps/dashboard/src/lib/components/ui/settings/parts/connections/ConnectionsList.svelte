<script lang="ts">
  import type { Connection, ConnectionScope } from "@reintersect/backend/schema";
  import type { OwnedConnectionRow } from "$lib/components/connections";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Plus from "@lucide/svelte/icons/plus";
  import { Button, Input } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";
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
  import {
    gotoWithinSettings,
    navigateWithinSettings,
  } from "$lib/components/ui/settings/settingsNavigation";
  import { useZero } from "$lib/components/zero";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import ConnectionRow from "./ConnectionRow.svelte";
  import ConnectionsError from "./ConnectionsError.svelte";
  import ConnectionsSkeleton from "./ConnectionsSkeleton.svelte";
  import OwnedConnectionNotices from "./OwnedConnectionNotices.svelte";
  import RemoveConnectionDialog from "./RemoveConnectionDialog.svelte";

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

  const WORKSPACE_INTEGRATIONS_HREF = "/settings/workspace/integrations";

  const isWorkspace = $derived(connectionScope === "workspace");
  const browseHref = $derived(
    isWorkspace ? "/settings/workspace/agents/connectors/add" : "/settings/agents/connectors/add",
  );

  let search = $state("");
  let removeTarget = $state<Connection | null>(null);
  let removeDialogOpen = $state(false);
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
    mergeConnections({
      composio: connectionsInScope(connectionsQuery.data ?? [], connectionScope),
      owned: scoped.owned,
      workspaceIntegrations: scoped.workspaceIntegrations,
    }),
  );

  const visibleConnections = $derived.by(() => {
    const term = search.trim().toLowerCase();
    if (!term) return connections;

    return connections.filter(
      ({ toolkitName, toolkitSlug }) =>
        toolkitName.toLowerCase().includes(term) || toolkitSlug.toLowerCase().includes(term),
    );
  });

  const flow = new ConnectionFlow({
    timeoutMs: CONNECTION_POLL_TIMEOUT_MS,
    onSettled: (outcome) => {
      const target = reconnectTarget;
      reconnectTarget = null;

      if (target === null) return;

      if (outcome.kind === "connected") {
        void queryClient.invalidateQueries({ queryKey: listKey });
        reconnectError = null;
        toast.success(`${target.toolkitName} reconnected`);

        return;
      }

      reconnectError =
        outcome.kind === "failed"
          ? `${target.toolkitName} did not finish reconnecting. Please try again.`
          : `We're still waiting on ${target.toolkitName}. Finish the approval in the other tab, then try again.`;
    },
  });

  const requestReconnect = async (connection: Connection) => {
    if (flow.isStarting || flow.isWaiting) return;

    reconnectError = null;
    reconnectTarget = connection;

    const start = await flow.begin(connection.toolkitSlug, connectionScope);

    if (!start.ok) {
      reconnectTarget = null;
      reconnectError = start.reason ?? `Failed to start reconnecting ${connection.toolkitName}`;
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

    if (result.type === "error") toast.error(`Failed to remove ${target.toolkitName}`);
  };

  const removeComposio = async (target: Connection) => {
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<readonly Connection[]>(listKey);

    dropConnection(queryClient, listKey, target.id);

    try {
      await removeMutation.mutateAsync(target.id);
    } catch {
      if (previous) queryClient.setQueryData(listKey, previous);
      toast.error(`Failed to remove ${target.toolkitName}`);
    }
  };

  const confirmRemove = async () => {
    const target = removeTarget;
    if (!target) return;

    removeDialogOpen = false;

    await (isOwnedConnection(target) ? removeOwned(target) : removeComposio(target));
  };
</script>

{#if removeTarget}
  <RemoveConnectionDialog
    bind:open={removeDialogOpen}
    toolkitName={removeTarget.toolkitName}
    onConfirm={confirmRemove}
  />
{/if}

<div class="flex items-center gap-3 pb-4">
  <Input
    placeholder="Search connectors..."
    class="h-9 min-w-0 flex-1 rounded-md bg-transparent text-base md:max-w-80 md:text-[13px]"
    bind:value={search}
    disabled={connections.length === 0}
  />
  <Button
    class="ml-auto h-9 shrink-0 rounded-md px-3 text-[13px]"
    aria-label="Add a connector"
    href={browseHref}
    onclick={(event) => navigateWithinSettings(event, browseHref)}
  >
    <Plus class="size-4" />
    <span class="hidden sm:inline">Add</span>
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
    Didn't open? Continue in a new tab
  </Button>
{/if}

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if connectionsQuery.isError && connections.length === 0}
    <ConnectionsError onRetry={() => connectionsQuery.refetch()} />
  {:else if connectionsQuery.isPending && connections.length === 0}
    <ConnectionsSkeleton />
  {:else if connections.length === 0}
    <div class="flex min-h-56 flex-col items-center justify-center px-6 text-center">
      <h4 class="font-medium">
        {isWorkspace ? "No workspace connectors yet" : "No connectors yet"}
      </h4>
      <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
        {#if isWorkspace}
          Connect an app and {agentNoun.lowerPlural} can use it for everyone here.
        {:else}
          Connect an app your {agentNoun.lowerPlural} can use when they work with you.
        {/if}
      </p>
      <Button
        class="mt-4"
        size="sm"
        href={browseHref}
        onclick={(event) => navigateWithinSettings(event, browseHref)}
      >
        <Plus class="size-3.5" />
        Add a connector
      </Button>
    </div>
  {:else if visibleConnections.length === 0}
    <div class="flex min-h-40 flex-col items-center justify-center px-6 text-center">
      <p class="text-sm font-medium">No matches</p>
      <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
        Nothing connected matches "{search.trim()}".
      </p>
    </div>
  {:else}
    {#each visibleConnections as connection, index (connection.id)}
      <ConnectionRow
        {connection}
        reconnecting={reconnectTarget?.id === connection.id}
        onRequestRemove={requestRemove}
        onRequestReconnect={(target) => void requestReconnect(target)}
        onRequestManage={() => gotoWithinSettings(WORKSPACE_INTEGRATIONS_HREF)}
      />
      {#if index < visibleConnections.length - 1}
        <div class="border-t border-border/70"></div>
      {/if}
    {/each}
  {/if}
</div>
