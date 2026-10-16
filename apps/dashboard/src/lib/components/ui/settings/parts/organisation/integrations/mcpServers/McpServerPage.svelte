<script lang="ts">
  import type { UpdateMcpToolsPayload } from "./types";
  import CircleOff from "@lucide/svelte/icons/circle-off";
  import ShieldAlert from "@lucide/svelte/icons/shield-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { toast } from "svelte-sonner";
  import { afterNavigate, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { mcpConnectLandingOf, withoutMcpConnectParams } from "$lib/components/apps/mcpConnect";
  import IntegrationNotice from "$lib/components/ui/settings/parts/organisation/integrations/IntegrationNotice.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { eq, McpConnectorsRPCClient } from "$lib/effect";
  import { useTitle } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import McpServerHeader from "./McpServerHeader.svelte";
  import McpServerSettings from "./McpServerSettings.svelte";
  import McpServerTools from "./McpServerTools.svelte";
  import { toolsNoticeOf } from "./mcpServerFailures";
  import { mcpConnectionStateOf, mcpToolsOfConnector } from "./mcpServerStatus";
  import { McpToolDraft } from "./mcpToolDraft.svelte";
  import { toolsNeedingReview } from "./mcpTools";

  const DIRECTORY_HREF = "/settings/workspace/integrations";
  const MESSAGE_CLASS = "rounded-xl border border-muted-foreground/20 px-4 py-3";

  interface Props {
    connectorId: string;
  }

  const { connectorId }: Props = $props();

  const agentNoun = useAgentNoun();
  const connectorsQuery = useZeroQuery(() => queries.mcpConnectors.workspace({}));
  const connectionsQuery = useZeroQuery(() => queries.mcpConnections.mine({}));

  const connector = $derived(
    (connectorsQuery.current ?? []).find((candidate) => candidate.id === connectorId) ?? null,
  );
  const connection = $derived(
    (connectionsQuery.current ?? []).find((candidate) => candidate.connectorId === connectorId),
  );
  const connectionState = $derived(mcpConnectionStateOf(connection));
  const tools = $derived(connector === null ? [] : mcpToolsOfConnector(connector));
  const reviewCount = $derived(toolsNeedingReview(tools).length);
  const draft = new McpToolDraft(() => ({
    tools,
    snapshotAt: connector?.toolSnapshotAt ?? null,
    updatedAt: connector?.updatedAt ?? 0,
  }));

  const name = $derived(connector?.name ?? "");

  let leaving = $state(false);

  const phase = $derived.by(() => {
    if (connector !== null) return "ready";
    if (leaving) return "leaving";
    if (connectorsQuery.error !== undefined) return "error";
    if (connectorsQuery.complete) return "notFound";

    return "loading";
  });

  const saveTools = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (payload: UpdateMcpToolsPayload) {
        const client = yield* McpConnectorsRPCClient;

        return yield* client.UpdateMcpConnectorTools(payload);
      }),
      onSuccess: () => draft.markSaved(),
      onError: (error) => {
        Option.match(toolsNoticeOf(error), {
          onNone: () => toast.error(m.mcp_connectors_tools_save_failed()),
          onSome: (notice) => draft.flag(notice),
        });
      },
    }),
  );

  const refreshTools = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (_checkedFrom: number | null) {
        const client = yield* McpConnectorsRPCClient;

        yield* client.RefreshMcpConnectorSnapshot({ connectorId });
      }),
      onError: () => toast.error(m.mcp_connectors_tools_refresh_failed()),
    }),
  );

  const removeServer = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (serverName: string) {
        const client = yield* McpConnectorsRPCClient;

        yield* client.RemoveMcpConnector({ connectorId });

        return serverName;
      }),
      onSuccess: () => {
        leaving = true;
        gotoWithinSettings(DIRECTORY_HREF);
      },
      onError: (_error: unknown, serverName: string) =>
        toast.error(m.mcp_connectors_remove_failed({ name: serverName })),
    }),
  );

  const disconnect = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (serverName: string) {
        const client = yield* McpConnectorsRPCClient;

        yield* client.DisconnectMcpConnection({ connectorId });

        return serverName;
      }),
      onError: (_error: unknown, serverName: string) =>
        toast.error(m.mcp_connectors_disconnect_failed({ name: serverName })),
    }),
  );

  const checkNote = $derived(
    refreshTools.isSuccess && refreshTools.variables === (connector?.toolSnapshotAt ?? null)
      ? m.mcp_connectors_tools_refresh_started({ name })
      : null,
  );

  const save = () => {
    if (connector === null) return;

    saveTools.mutate({
      connectorId,
      snapshotAt: connector.toolSnapshotAt === null ? null : new Date(connector.toolSnapshotAt),
      ...draft.payload,
    });
  };

  useTitle((titleStore) => {
    titleStore.title =
      name.length === 0
        ? m.mcp_connectors_fallback_page_title()
        : m.mcp_connectors_page_title({ name });
  });

  afterNavigate((navigation) => {
    const url = navigation?.to?.url;

    if (url === undefined) return;

    const landing = mcpConnectLandingOf(url.searchParams, connectorId);

    if (Option.isNone(landing)) return;

    if (landing.value.kind !== "connected") {
      toast.error(
        name.length === 0
          ? m.mcp_connectors_connect_failed_generic()
          : m.mcp_connectors_connect_failed_toast({ name }),
      );
    }

    replaceState(withoutMcpConnectParams(url), page.state);
  });
</script>

{#snippet heading()}
  <McpServerHeader
    {connector}
    {connectionState}
    disconnecting={disconnect.isPending}
    ondisconnect={() => disconnect.mutate(name)}
  />
{/snippet}

<SettingsPageShell
  title={m.common_labels_integrations()}
  back={{ href: DIRECTORY_HREF, label: m.common_labels_integrations() }}
  heading={phase === "ready" || phase === "loading" ? heading : undefined}
>
  {#if phase === "error"}
    <div class={MESSAGE_CLASS} role="status">
      <p class="text-[13px] text-muted-foreground">{m.mcp_connectors_load_failed_one()}</p>
      <Button
        variant="ghost"
        size="sm"
        class="-ml-2 mt-1.5 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => connectorsQuery.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if phase === "notFound"}
    <p class="{MESSAGE_CLASS} text-[13px] text-muted-foreground" role="status">
      {m.mcp_connectors_not_found()}
    </p>
  {:else if phase === "loading"}
    <div class="space-y-4">
      <Skeleton class="h-56 w-full rounded-xl" />
      <Skeleton class="h-28 w-full rounded-xl" />
    </div>
  {:else if connector !== null}
    <div class="space-y-4">
      {#if connector.status === "Disabled"}
        <IntegrationNotice
          icon={CircleOff}
          title={m.mcp_connectors_off_title()}
          body={m.mcp_connectors_off_body({ nounTitlePlural: agentNoun.titlePlural })}
        />
      {:else if reviewCount > 0 && draft.needsReview}
        <IntegrationNotice
          icon={ShieldAlert}
          tone="warning"
          title={m.mcp_connectors_review_title({ count: reviewCount })}
          body={m.mcp_connectors_review_body({ nounTitlePlural: agentNoun.titlePlural })}
        />
      {/if}

      <div>
        <McpServerTools
          {draft}
          checkedAt={connector.toolSnapshotAt}
          connected={connectionState === "connected"}
          checking={refreshTools.isPending}
          {checkNote}
          saving={saveTools.isPending}
          oncheck={() => refreshTools.mutate(connector.toolSnapshotAt)}
          onsave={save}
        />
      </div>

      <McpServerSettings
        {connector}
        removing={removeServer.isPending}
        onremove={() => removeServer.mutate(name)}
      />
    </div>
  {/if}
</SettingsPageShell>
