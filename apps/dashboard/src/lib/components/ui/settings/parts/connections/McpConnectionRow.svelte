<script lang="ts">
  import type { ProactiveReadState } from "./proactiveReads";
  import type { MyMcpConnectionRow } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { page } from "$app/state";
  import { AppLogo } from "$lib/components/apps";
  import { mcpConnectHref, mcpConnectReturnPath } from "$lib/components/apps/mcpConnect";
  import { CONNECTION_TONE_CLASS, formatConnectionDate } from "$lib/components/connections";
  import McpServerTile from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTile.svelte";
  import { RECONNECT_PILL_CLASS } from "./connectionRowStyles";
  import ProactiveReadSwitch from "./ProactiveReadSwitch.svelte";

  interface Props {
    connection: MyMcpConnectionRow;
    proactiveRead?: ProactiveReadState;
    onRequestDisconnect: (connection: MyMcpConnectionRow) => void;
  }

  const { connection, proactiveRead, onRequestDisconnect }: Props = $props();

  const reconnectHref = $derived(
    connection.reconnectable
      ? mcpConnectHref({
          connectorId: connection.mcpConnectorId,
          returnTo: mcpConnectReturnPath(page.url),
        })
      : null,
  );

  const summary = $derived.by(() => {
    const connectedOn = formatConnectionDate(connection.createdAt);
    const status =
      connectedOn === null
        ? m.common_status_connected()
        : m.settings_agents_connectors_connected_since({ date: connectedOn });

    return m.mcp_connectors_row_detail({ host: connection.host, status });
  });
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area class="block px-4 py-4 sm:px-5">
    <div class="group @container flex items-center gap-3.5" data-testid="mcp-connection-row">
      {#if connection.appId === null}
        <McpServerTile />
      {:else}
        <AppLogo
          appId={connection.appId}
          name={connection.toolkitName}
          iconAssetId={connection.iconAssetId}
        />
      {/if}

      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-center gap-2">
          <span class="truncate text-sm font-medium">{connection.toolkitName}</span>
          {#if reconnectHref !== null}
            <a
              href={reconnectHref}
              class={RECONNECT_PILL_CLASS}
              aria-label={m.settings_agents_connectors_reconnect_label({
                toolkit: connection.toolkitName,
              })}
            >
              {m.common_status_needs_reconnection()}
            </a>
          {:else if connection.status === "EXPIRED"}
            <span class={cn("shrink-0", CONNECTION_TONE_CLASS.attention)}>
              {m.common_status_expired()}
            </span>
          {/if}
        </span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">{summary}</span>
      </span>

      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            type="button"
            class="rounded-full p-1 transition-colors hover:bg-muted-foreground/10"
            aria-label={m.settings_agents_connectors_actions_label({ toolkit: connection.toolkitName })}
            {...props}
          >
            <Ellipsis class="size-4 shrink-0 text-muted-foreground transition-colors" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </div>
    {#if proactiveRead}
      <div class="mt-3 pl-[2.375rem]">
        <ProactiveReadSwitch read={proactiveRead} />
      </div>
    {/if}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    {#if reconnectHref !== null}
      <DropdownContextMenu.Item
        class="group flex items-center gap-3.5"
        onSelect={() => window.location.assign(reconnectHref)}
      >
        <RotateCcw class="size-4 shrink-0 text-muted-foreground transition-colors" />
        <span class="block text-sm font-medium">{m.common_actions_reconnect()}</span>
      </DropdownContextMenu.Item>
    {/if}

    <DropdownContextMenu.Item
      class="group flex items-center gap-3.5"
      onSelect={() => onRequestDisconnect(connection)}
    >
      <Unplug class="size-4 shrink-0 text-muted-foreground transition-colors" />
      <span class="block text-sm font-medium">{m.common_actions_disconnect()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
