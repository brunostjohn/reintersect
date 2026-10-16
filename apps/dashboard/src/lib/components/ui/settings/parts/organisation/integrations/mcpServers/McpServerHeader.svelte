<script lang="ts">
  import type { McpConnectionState, WorkspaceMcpConnector } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import { Option } from "effect";
  import { mcpConnectHref } from "$lib/components/apps/mcpConnect";
  import { formatConnectionDate } from "$lib/components/connections/formatConnectionDate";
  import DisconnectMcpServerDialog from "./DisconnectMcpServerDialog.svelte";
  import McpServerTile from "./McpServerTile.svelte";
  import { hostOf, mcpServerHref, mcpSignInOf } from "./mcpServerStatus";

  const LINK_BUTTON_CLASS =
    "inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
  const OUTLINE_CLASS = "border bg-background hover:bg-muted/50";

  interface Props {
    connector: WorkspaceMcpConnector | null;
    connectionState: McpConnectionState;
    disconnecting: boolean;
    ondisconnect: () => void;
  }

  const { connector, connectionState, disconnecting, ondisconnect }: Props = $props();

  let disconnectOpen = $state(false);

  const connectable = $derived(
    connector !== null &&
      connector.status !== "Disabled" &&
      connector.registrationMode !== "ReintersectAuth" &&
      connectionState !== "connected",
  );
  const disconnectable = $derived(connectionState !== "none");
  const facts = $derived.by(() => {
    if (connector === null) return "";

    const date = formatConnectionDate(new Date(connector.createdAt).toISOString()) ?? "";

    return m.mcp_connectors_header_facts({ host: hostOf(connector.url), date });
  });
  const signIn = $derived(connector === null ? null : Option.getOrNull(mcpSignInOf(connector)));
</script>

<div class="min-w-0">
  {#if connector === null}
    <div class="flex items-center gap-4">
      <Skeleton class="hidden size-10 shrink-0 rounded-[20%] @lg/settings:block" />
      <div class="min-w-0 flex-1 space-y-2">
        <Skeleton class="h-5 w-40" />
        <Skeleton class="h-3.5 w-56" />
      </div>
    </div>
  {:else}
    <DisconnectMcpServerDialog
      bind:open={disconnectOpen}
      name={connector.name}
      onConfirm={() => {
        disconnectOpen = false;
        ondisconnect();
      }}
    />

    <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
      <McpServerTile size="header" class="hidden @lg/settings:flex" />
      <div class="min-w-0 flex-1 basis-56">
        <div class="flex min-w-0 items-center gap-2">
          <McpServerTile class="@lg/settings:hidden" />
          <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{connector.name}</h1>
        </div>
        <p class="mt-1 truncate text-[13px] text-muted-foreground">{facts}</p>
        {#if signIn !== null}
          <p
            class={cn(
              "mt-1 flex items-start gap-1.5 text-pretty text-xs",
              signIn.elsewhere ? "text-warning" : "text-muted-foreground",
            )}
          >
            {#if signIn.elsewhere}
              <span class="flex h-[1lh] shrink-0 items-center">
                <TriangleAlert class="size-3.5" aria-hidden="true" />
              </span>
              {m.mcp_connectors_sign_in_elsewhere({ host: signIn.host })}
            {:else}
              {m.mcp_connectors_sign_in_host({ host: signIn.host })}
            {/if}
          </p>
        {/if}
        {#if connectionState === "connected"}
          <p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <CircleCheck class="size-3.5 text-success" aria-hidden="true" />
            {m.mcp_connectors_connected()}
          </p>
        {:else if connectionState === "expired"}
          <p class="mt-1 flex items-center gap-1.5 text-xs text-warning">
            <TriangleAlert class="size-3.5" aria-hidden="true" />
            {m.mcp_connectors_connection_expired()}
          </p>
        {/if}
      </div>
      {#if disconnectable || connectable}
        <div class="flex shrink-0 items-center gap-2">
          {#if disconnectable}
            <button
              type="button"
              class={cn(
                LINK_BUTTON_CLASS,
                OUTLINE_CLASS,
                "gap-1.5 disabled:pointer-events-none disabled:opacity-70",
              )}
              disabled={disconnecting}
              onclick={() => (disconnectOpen = true)}
            >
              {#if disconnecting}
                <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
              {/if}
              {m.common_actions_disconnect()}
            </button>
          {/if}
          {#if connectable}
            <a
              href={mcpConnectHref({
                connectorId: connector.id,
                returnTo: mcpServerHref(connector.id),
              })}
              class={cn(
                LINK_BUTTON_CLASS,
                connector.toolSnapshotAt === null
                  ? "bg-brand-600 text-white hover:bg-brand-700"
                  : OUTLINE_CLASS,
              )}
            >
              {connectionState === "expired"
                ? m.common_actions_reconnect()
                : m.mcp_connectors_connect_action()}
            </a>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>
