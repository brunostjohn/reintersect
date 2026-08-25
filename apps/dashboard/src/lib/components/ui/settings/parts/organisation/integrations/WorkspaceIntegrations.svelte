<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import type { WorkspaceIntegrationQueryRow } from "./types";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { mutators, queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { useConnectionCallbackToasts } from "$lib/components/connections";
  import ConnectionsSkeleton from "$lib/components/ui/settings/parts/agents/connections/ConnectionsSkeleton.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { eq, IntegrationsRPCClient } from "$lib/effect";
  import DisconnectWorkspaceIntegrationDialog from "./DisconnectWorkspaceIntegrationDialog.svelte";
  import { WORKSPACE_INTEGRATIONS } from "./definitions";
  import WorkspaceIntegrationCard from "./WorkspaceIntegrationCard.svelte";

  const z = useZero();
  const query = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

  const rows = $derived(query.current ?? []);

  const rowsByProvider = $derived(new Map(rows.map((row) => [row.provider, row])));

  let connectingProvider = $state<IntegrationProviderValue | null>(null);
  let disconnectTarget = $state<WorkspaceIntegrationQueryRow | null>(null);
  let disconnectDialogOpen = $state(false);

  const beginMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (provider: IntegrationProviderValue) {
        const client = yield* IntegrationsRPCClient;

        return yield* client.BeginWorkspaceIntegration({ provider });
      }),
    }),
  );

  const connect = async (provider: IntegrationProviderValue) => {
    if (connectingProvider !== null) return;

    connectingProvider = provider;

    try {
      const { authorizeUrl } = await beginMutation.mutateAsync(provider);

      window.location.assign(authorizeUrl);
    } catch {
      connectingProvider = null;
      toast.error(`Failed to start connecting ${integrationProviderLabel(provider)}`);
    }
  };

  const requestDisconnect = (row: WorkspaceIntegrationQueryRow) => {
    disconnectTarget = row;
    disconnectDialogOpen = true;
  };

  const confirmDisconnect = async () => {
    const target = disconnectTarget;
    if (target === null) return;

    disconnectDialogOpen = false;

    const { server } = z.mutate(
      mutators.workspaceIntegrations.disconnect({ provider: target.provider }),
    );
    const result = await server.catch((error) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      toast.error(`Failed to disconnect ${integrationProviderLabel(target.provider)}`);
    }
  };

  useConnectionCallbackToasts();
</script>

{#if disconnectTarget}
  <DisconnectWorkspaceIntegrationDialog
    bind:open={disconnectDialogOpen}
    providerLabel={integrationProviderLabel(disconnectTarget.provider)}
    onConfirm={() => void confirmDisconnect()}
  />
{/if}

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8">
    <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">Integrations</h1>
    <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">
      Apps Reintersect can use across your workspace.
    </p>
  </header>

  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#if !query.complete && rows.length === 0}
      <ConnectionsSkeleton rows={WORKSPACE_INTEGRATIONS.length} />
    {:else}
      {#each WORKSPACE_INTEGRATIONS as integration, index (integration.provider)}
        <WorkspaceIntegrationCard
          {integration}
          row={rowsByProvider.get(integration.provider) ?? null}
          connecting={connectingProvider === integration.provider}
          onConnect={() => void connect(integration.provider)}
          onRequestDisconnect={requestDisconnect}
        />
        {#if index < WORKSPACE_INTEGRATIONS.length - 1}
          <div class="border-t border-border/70"></div>
        {/if}
      {/each}
    {/if}
  </div>
</section>
